# known-error-code

Proposes the code of a new known error, which its author then writes in the source:

```bash
pnpm known-error:code <runbook-key> <name-in-kebab-case>   # add --common for a known error of the whole family
```

For a runbook not registered yet, or documented only in go-runbooks, add `--product <PRODUCT> --kind <KIND>`. A code
that a known error of the catalog already has is refused, with its runbook, unless it is the common code asked with
`--common`.
