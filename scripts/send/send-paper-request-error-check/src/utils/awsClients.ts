import type { GOScript } from '@go-automation/go-script';
import { SENDTimelineService } from '@go-automation/go-send';
import type { AWSClientProvider } from '@pagopa/go-aws/all';
import { AWSDynamoDBService } from '@pagopa/go-aws/dynamodb';
import { AWSS3Service } from '@pagopa/go-aws/s3';
import type { SendPaperRequestErrorCheckConfig } from '../types/index.js';

/**
 * Servizi AWS di una esecuzione, creati alla prima richiesta e poi riusati da tutti i passi.
 * La creazione è pigra: un passo che usa solo il profilo Core non richiede il profilo Confinfo.
 */
export class PaperRequestAwsServices {
  private coreDynamoDBService?: AWSDynamoDBService;
  private timelineService?: SENDTimelineService;
  private confinfoDynamoDBService?: AWSDynamoDBService;
  private confinfoS3Service?: AWSS3Service;
  private safestorageBucketName?: string;

  constructor(
    private readonly script: GOScript,
    private readonly config: SendPaperRequestErrorCheckConfig,
  ) {}

  /**
   * Servizio DynamoDB del profilo Core.
   *
   * @returns Il servizio, creato alla prima chiamata
   */
  coreDynamoDB(): AWSDynamoDBService {
    this.coreDynamoDBService ??= new AWSDynamoDBService(this.clientsOf('Core', this.config.awsProfileCore).dynamoDB);
    return this.coreDynamoDBService;
  }

  /**
   * Servizio di lettura di pn-Timelines, sul profilo Core.
   *
   * @returns Il servizio, creato alla prima chiamata
   */
  timelines(): SENDTimelineService {
    this.timelineService ??= new SENDTimelineService(this.clientsOf('Core', this.config.awsProfileCore).dynamoDB);
    return this.timelineService;
  }

  /**
   * Servizio DynamoDB del profilo Confinfo.
   *
   * @returns Il servizio, creato alla prima chiamata
   */
  confinfoDynamoDB(): AWSDynamoDBService {
    this.confinfoDynamoDBService ??= new AWSDynamoDBService(
      this.clientsOf('Confinfo', this.config.awsProfileConfinfo).dynamoDB,
    );
    return this.confinfoDynamoDBService;
  }

  /**
   * Servizio S3 del profilo Confinfo (SafeStorage).
   *
   * @returns Il servizio, creato alla prima chiamata
   */
  confinfoS3(): AWSS3Service {
    this.confinfoS3Service ??= new AWSS3Service(this.clientsOf('Confinfo', this.config.awsProfileConfinfo).s3);
    return this.confinfoS3Service;
  }

  /**
   * Bucket SafeStorage: quello configurato con `--bucket`, altrimenti il primo bucket `safestorage`
   * non di staging del profilo Confinfo. La ricerca si fa una sola volta per esecuzione.
   *
   * @returns Il nome del bucket
   */
  async safestorageBucket(): Promise<string> {
    if (this.safestorageBucketName === undefined) {
      const configuredBucket = this.config.bucket?.trim() ?? '';
      this.safestorageBucketName = configuredBucket !== '' ? configuredBucket : await this.findSafestorageBucket();
    }
    return this.safestorageBucketName;
  }

  private async findSafestorageBucket(): Promise<string> {
    const buckets = await this.confinfoS3().listBuckets();
    const target = buckets.find((b) => b.name.includes('safestorage') && !b.name.includes('staging'));
    if (target === undefined) {
      throw new Error(
        'Bucket SafeStorage non trovato con il profilo Confinfo: verificare le credenziali AWS o specificare --bucket.',
      );
    }
    return target.name;
  }

  private clientsOf(label: 'Core' | 'Confinfo', override: string | undefined): AWSClientProvider {
    if (override) return this.script.aws.clients.get(override);
    return this.script.aws.clients.get(this.findProfile(label));
  }

  private findProfile(label: 'Core' | 'Confinfo'): string {
    const profileNames = this.script.aws.clients.profileNames;
    const match = profileNames.find((p) => p.toLowerCase().includes(label.toLowerCase()));
    if (match) return match;
    throw new Error(
      `Impossibile identificare il profilo AWS ${label} tra quelli configurati: [${profileNames.join(', ')}]. ` +
        `Assicurati che il nome del profilo contenga "${label.toLowerCase()}" o specifica --awsProfile${label}.`,
    );
  }
}
