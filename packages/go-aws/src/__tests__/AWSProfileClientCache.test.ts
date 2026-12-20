import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, it } from 'node:test';

import { AssumeRoleCommand } from '@aws-sdk/client-sts';
import type { STSClient } from '@aws-sdk/client-sts';

import type { AWSClientBaseConfig } from '../AWSClientBaseConfig.js';
import type { AWSClientFactory } from '../AWSClientFactory.js';
import { AWSProfileClientCache } from '../AWSProfileClientCache.js';
import { STS_CLIENT } from '../STS_CLIENT.js';
import { FakeAwsClient } from './helpers/FakeAwsClient.js';

/** Counts the GetCallerIdentity calls a cache actually makes. */
interface ScriptedSts {
  readonly sends: ReadonlyArray<unknown>;
  send(command: unknown): Promise<{ readonly Account?: string; readonly Arn?: string }>;
  destroy(): void;
}

/** A scripted answer: an account id, a full identity, a failure, or an empty response. */
type StsOutcome = string | { readonly Account: string; readonly Arn: string } | Error | undefined;

function scriptedSts(outcomes: ReadonlyArray<StsOutcome>): ScriptedSts {
  const sends: unknown[] = [];
  const remaining = [...outcomes];
  return {
    sends,
    async send(command: unknown): Promise<{ readonly Account?: string; readonly Arn?: string }> {
      await Promise.resolve();
      sends.push(command);
      const next = remaining.shift();
      if (next instanceof Error) throw next;
      if (next === undefined) return {};
      return typeof next === 'string' ? { Account: next } : next;
    },
    destroy(): void {
      /* no resources */
    },
  };
}

interface FakeClient {
  readonly config: AWSClientBaseConfig;
  destroyed: boolean;
  destroy(): void;
}

function fakeFactory(key: string, created: FakeClient[]): AWSClientFactory<FakeClient> {
  return {
    key,
    create: (config) => {
      const client: FakeClient = {
        config,
        destroyed: false,
        destroy() {
          this.destroyed = true;
        },
      };
      created.push(client);
      return client;
    },
  };
}

describe('AWSProfileClientCache — clients', () => {
  it('creates each client kind once, with the region of the cache', () => {
    const created: FakeClient[] = [];
    const s3Like = fakeFactory('fake-s3', created);
    const sqsLike = fakeFactory('fake-sqs', created);
    const cache = new AWSProfileClientCache({ region: 'eu-central-1' });

    const first = cache.client(s3Like);
    assert.strictEqual(cache.client(s3Like), first, 'the client is cached per factory key');
    assert.notStrictEqual(cache.client(sqsLike), first, 'different keys get different clients');
    assert.strictEqual(created.length, 2);
    assert.strictEqual(first.config.region, 'eu-central-1');
    assert.strictEqual(first.config.credentials, undefined, 'no profile: default credential chain');
  });

  it('passes a profile credential provider when a profile is configured', () => {
    const created: FakeClient[] = [];
    const cache = new AWSProfileClientCache({ profile: '  sso_prod  ', region: 'eu-south-1' });

    const client = cache.client(fakeFactory('fake', created));

    assert.strictEqual(typeof client.config.credentials, 'function');
    assert.strictEqual(cache.getProfile(), 'sso_prod');
    assert.strictEqual(cache.getRegion(), 'eu-south-1');
  });

  it('reports the default profile and region when none are configured', () => {
    const cache = new AWSProfileClientCache({});

    assert.strictEqual(cache.getProfile(), 'default');
    assert.strictEqual(cache.getRegion(), 'eu-south-1');
  });

  it('destroys every created client on close and recreates them afterwards', () => {
    const created: FakeClient[] = [];
    const factory = fakeFactory('fake', created);
    const cache = new AWSProfileClientCache({ region: 'eu-south-1' });

    const first = cache.client(factory);
    cache.close();

    assert.strictEqual(first.destroyed, true);
    assert.notStrictEqual(cache.client(factory), first, 'close() drops the cached client');
  });
});

describe('AWSProfileClientCache — assumed role', () => {
  const role = { roleArn: 'arn:aws:iam::123456789012:role/readonly', sessionName: 'reader' };

  it('gives every client the credentials of the role, assumed with those of the profile', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'go-aws-role-'));
    const files = {
      AWS_SHARED_CREDENTIALS_FILE: path.join(directory, 'credentials'),
      AWS_CONFIG_FILE: path.join(directory, 'config'),
    };
    await fs.writeFile(
      files.AWS_SHARED_CREDENTIALS_FILE,
      ['default', 'source']
        .map((name) => `[${name}]\naws_access_key_id = ${name}-id\naws_secret_access_key = ${name}-secret\n`)
        .join('\n'),
    );
    await fs.writeFile(files.AWS_CONFIG_FILE, '');
    const previous = Object.keys(files).map((name) => [name, process.env[name]] as const);
    Object.assign(process.env, files);
    t.after(async () => {
      for (const [name, value] of previous) {
        if (value === undefined) Reflect.deleteProperty(process.env, name);
        else process.env[name] = value;
      }
      await fs.rm(directory, { recursive: true });
    });
    const expiration = new Date('2026-12-20T11:00:00Z');
    const sts = new FakeAwsClient([
      {
        Credentials: { AccessKeyId: 'id', SecretAccessKey: 'secret', SessionToken: 'token', Expiration: expiration },
        AssumedRoleUser: {
          AssumedRoleId: 'role:reader',
          Arn: 'arn:aws:sts::123456789012:assumed-role/readonly/reader',
        },
      },
    ]);
    const destroy = t.mock.fn();
    const create = t.mock.method(STS_CLIENT, 'create', () => Object.assign(sts, { destroy }).as<STSClient>());
    const cache = new AWSProfileClientCache({ profile: 'source', region: 'eu-south-1', role });

    const { credentials } = cache.client(fakeFactory('fake', [])).config;

    assert.strictEqual(create.mock.callCount(), 0, 'the role is assumed only when a client needs it');
    assert.deepStrictEqual(await credentials?.(), {
      accessKeyId: 'id',
      secretAccessKey: 'secret',
      sessionToken: 'token',
      expiration,
      accountId: '123456789012',
    });
    assert.deepStrictEqual(sts.inputs(AssumeRoleCommand), [{ RoleArn: role.roleArn, RoleSessionName: 'reader' }]);
    const source = create.mock.calls[0]?.arguments[0];
    assert.strictEqual(source?.region, 'eu-south-1');
    assert.strictEqual((await source.credentials?.())?.accessKeyId, 'source-id');
    assert.strictEqual(destroy.mock.callCount(), 1);
  });

  it('resolves the identity of the role, not that of the account it is assumed from', async (t) => {
    const arn = 'arn:aws:sts::123456789012:assumed-role/readonly/reader';
    t.mock.method(STS_CLIENT, 'create', (config: AWSClientBaseConfig) => {
      const sts = new FakeAwsClient(async (command) => {
        if (command instanceof AssumeRoleCommand) {
          return { Credentials: { AccessKeyId: 'role-id', SecretAccessKey: 'secret' }, AssumedRoleUser: { Arn: arn } };
        }
        const isRole = (await config.credentials?.())?.accessKeyId === 'role-id';
        return isRole ? { Account: '123456789012', Arn: arn } : { Account: '000000000000' };
      });
      return Object.assign(sts, { destroy: t.mock.fn() }).as<STSClient>();
    });

    const source = new AWSProfileClientCache({ region: 'eu-south-1' });
    const assumed = new AWSProfileClientCache({ region: 'eu-south-1', role });

    assert.deepStrictEqual(await source.resolveIdentity(), { accountId: '000000000000' });
    assert.deepStrictEqual(await assumed.resolveIdentity(), { accountId: '123456789012', arn });
    assert.strictEqual(await assumed.resolveAccountId(), '123456789012');
  });

  it('fails when the role is refused or returns no credentials, and closes its client', async (t) => {
    const sts = new FakeAwsClient([new Error('AccessDenied'), {}]);
    const destroy = t.mock.fn();
    t.mock.method(STS_CLIENT, 'create', () => Object.assign(sts, { destroy }).as<STSClient>());
    const { credentials } = new AWSProfileClientCache({ role }).client(fakeFactory('fake', [])).config;

    await assert.rejects(async () => credentials?.(), /AccessDenied/u);
    await assert.rejects(async () => credentials?.(), /no credentials for the role/u);
    assert.strictEqual(destroy.mock.callCount(), 2);
  });
});

describe('AWSProfileClientCache — account identity', () => {
  it('shares one GetCallerIdentity across concurrent callers and reuses it later', async (t) => {
    const sts = scriptedSts(['123456789012']);
    t.mock.method(STS_CLIENT, 'create', () => sts as unknown as STSClient);
    const cache = new AWSProfileClientCache({ profile: 'profile-prod', region: 'eu-south-1' });

    const resolved = await Promise.all([cache.resolveAccountId(), cache.resolveAccountId(), cache.resolveAccountId()]);
    await cache.resolveAccountId();

    assert.deepStrictEqual(resolved, ['123456789012', '123456789012', '123456789012']);
    assert.strictEqual(sts.sends.length, 1, 'the lookup must be shared, not repeated');
  });

  it('drops a failed lookup, so a renewed SSO session can recover', async (t) => {
    const sts = scriptedSts([new Error('ExpiredToken'), '222222222222']);
    t.mock.method(STS_CLIENT, 'create', () => sts as unknown as STSClient);
    const cache = new AWSProfileClientCache({ profile: 'sso_uat', region: 'eu-south-1' });

    await assert.rejects(async () => cache.resolveAccountId(), /ExpiredToken/u);

    assert.strictEqual(await cache.resolveAccountId(), '222222222222');
    assert.strictEqual(sts.sends.length, 2);
  });

  it('rejects an identity that carries no account id, naming the profile', async (t) => {
    const sts = scriptedSts([undefined]);
    t.mock.method(STS_CLIENT, 'create', () => sts as unknown as STSClient);
    const cache = new AWSProfileClientCache({ profile: 'sso_uat', region: 'eu-south-1' });

    await assert.rejects(async () => cache.resolveAccountId(), /sso_uat/u);
  });
});

describe('AWSProfileClientCache — caller identity', () => {
  const ssoArn = 'arn:aws:sts::111111111111:assumed-role/AWSReservedSSO_ReadOnly_0123456789abcdef/user';

  it('returns account id and ssoArn, sharing one lookup with resolveAccountId', async (t) => {
    const sts = scriptedSts([{ Account: '111111111111', Arn: ssoArn }]);
    t.mock.method(STS_CLIENT, 'create', () => sts as unknown as STSClient);
    const cache = new AWSProfileClientCache({ profile: 'profile-a', region: 'eu-south-1' });

    const [identity, accountId] = await Promise.all([cache.resolveIdentity(), cache.resolveAccountId()]);

    assert.deepStrictEqual(identity, { accountId: '111111111111', arn: ssoArn });
    assert.strictEqual(accountId, '111111111111');
    assert.strictEqual(sts.sends.length, 1);
  });

  it('omits the ssoArn when STS does not return it', async (t) => {
    const sts = scriptedSts(['111111111111']);
    t.mock.method(STS_CLIENT, 'create', () => sts as unknown as STSClient);
    const cache = new AWSProfileClientCache({ profile: 'profile-a', region: 'eu-south-1' });

    assert.deepStrictEqual(await cache.resolveIdentity(), { accountId: '111111111111' });
  });

  it('forgets the identity on close', async (t) => {
    const sts = scriptedSts([
      { Account: '111111111111', Arn: ssoArn },
      { Account: '111111111111', Arn: ssoArn },
    ]);
    t.mock.method(STS_CLIENT, 'create', () => sts as unknown as STSClient);
    const cache = new AWSProfileClientCache({ profile: 'profile-a', region: 'eu-south-1' });

    await cache.resolveIdentity();
    cache.close();
    await cache.resolveIdentity();

    assert.strictEqual(sts.sends.length, 2);
  });
});
