# `configuration` Submodule <a name="`configuration` Submodule" id="shady-island.configuration"></a>


## Structs <a name="Structs" id="Structs"></a>

### AddDirectoryOptions <a name="AddDirectoryOptions" id="shady-island.configuration.AddDirectoryOptions"></a>

Options for the `ShellCommands.addDirectory` method.

#### Initializer <a name="Initializer" id="shady-island.configuration.AddDirectoryOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const addDirectoryOptions: configuration.AddDirectoryOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.AddDirectoryOptions.property.group">group</a></code> | <code>string</code> | The group name or numeric group ID to assign as the directory group. |
| <code><a href="#shady-island.configuration.AddDirectoryOptions.property.mode">mode</a></code> | <code>string</code> | The file mode, e.g. 2755, 0400. |
| <code><a href="#shady-island.configuration.AddDirectoryOptions.property.owner">owner</a></code> | <code>string</code> | The username or numeric user ID to assign as the directory owner. |

---

##### `group`<sup>Optional</sup> <a name="group" id="shady-island.configuration.AddDirectoryOptions.property.group"></a>

```typescript
public readonly group: string;
```

- *Type:* string

The group name or numeric group ID to assign as the directory group.

---

##### `mode`<sup>Optional</sup> <a name="mode" id="shady-island.configuration.AddDirectoryOptions.property.mode"></a>

```typescript
public readonly mode: string;
```

- *Type:* string

The file mode, e.g. 2755, 0400.

---

##### `owner`<sup>Optional</sup> <a name="owner" id="shady-island.configuration.AddDirectoryOptions.property.owner"></a>

```typescript
public readonly owner: string;
```

- *Type:* string

The username or numeric user ID to assign as the directory owner.

---

### CertbotAddOnProps <a name="CertbotAddOnProps" id="shady-island.configuration.CertbotAddOnProps"></a>

Configuration properties for `CertbotAddOn`.

#### Initializer <a name="Initializer" id="shady-island.configuration.CertbotAddOnProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const certbotAddOnProps: configuration.CertbotAddOnProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.CertbotAddOnProps.property.certificates">certificates</a></code> | <code><a href="#shady-island.configuration.CertbotCertificateOptions">CertbotCertificateOptions</a>[]</code> | The certificates to obtain and renew. |
| <code><a href="#shady-island.configuration.CertbotAddOnProps.property.backup">backup</a></code> | <code><a href="#shady-island.configuration.CertbotBackupOptions">CertbotBackupOptions</a></code> | Where to back up and restore Certbot's state. |
| <code><a href="#shady-island.configuration.CertbotAddOnProps.property.deployCommands">deployCommands</a></code> | <code>string[]</code> | Shell commands run after each new, renewed, or restored certificate. |
| <code><a href="#shady-island.configuration.CertbotAddOnProps.property.email">email</a></code> | <code>string</code> | The email address for the ACME account. |
| <code><a href="#shady-island.configuration.CertbotAddOnProps.property.issuePriority">issuePriority</a></code> | <code>number</code> | The priority for the first issuances, or the deploy commands for restored certificates. |
| <code><a href="#shady-island.configuration.CertbotAddOnProps.property.setupPriority">setupPriority</a></code> | <code>number</code> | The priority for the restore, hooks, and account registration. |

---

##### `certificates`<sup>Required</sup> <a name="certificates" id="shady-island.configuration.CertbotAddOnProps.property.certificates"></a>

```typescript
public readonly certificates: CertbotCertificateOptions[];
```

- *Type:* <a href="#shady-island.configuration.CertbotCertificateOptions">CertbotCertificateOptions</a>[]

The certificates to obtain and renew.

Each certificate is issued and renewed on its own, so a failure for one
doesn't hold up the others.

---

##### `backup`<sup>Optional</sup> <a name="backup" id="shady-island.configuration.CertbotAddOnProps.property.backup"></a>

```typescript
public readonly backup: CertbotBackupOptions;
```

- *Type:* <a href="#shady-island.configuration.CertbotBackupOptions">CertbotBackupOptions</a>
- *Default:* No backup or restore

Where to back up and restore Certbot's state.

---

##### `deployCommands`<sup>Optional</sup> <a name="deployCommands" id="shady-island.configuration.CertbotAddOnProps.property.deployCommands"></a>

```typescript
public readonly deployCommands: string[];
```

- *Type:* string[]
- *Default:* No commands

Shell commands run after each new, renewed, or restored certificate.

The commands are shared by every certificate. On first boot, they run
once for each certificate that was issued or restored.

Each command gets its own deploy hook file, run in order with `set -eu`,
so a failing command doesn't stop the others. Put steps that depend on
each other in one command, joined with `&&`.

Certbot sets the environment variable `RENEWED_LINEAGE` to the
certificate's directory and `RENEWED_DOMAINS` to its space-separated
domains. You can use these variables in your commands, for example to
act on only some certificates.

---

##### `email`<sup>Optional</sup> <a name="email" id="shady-island.configuration.CertbotAddOnProps.property.email"></a>

```typescript
public readonly email: string;
```

- *Type:* string
- *Default:* The account is registered without an email address

The email address for the ACME account.

Let's Encrypt uses it for account recovery and policy notices. It no
longer sends expiry warnings.

---

##### `issuePriority`<sup>Optional</sup> <a name="issuePriority" id="shady-island.configuration.CertbotAddOnProps.property.issuePriority"></a>

```typescript
public readonly issuePriority: number;
```

- *Type:* number
- *Default:* 50

The priority for the first issuances, or the deploy commands for restored certificates.

It runs late by default because webroot validation needs DNS and a
running web server. When every certificate uses Route 53 validation, it
can run earlier.

---

##### `setupPriority`<sup>Optional</sup> <a name="setupPriority" id="shady-island.configuration.CertbotAddOnProps.property.setupPriority"></a>

```typescript
public readonly setupPriority: number;
```

- *Type:* number
- *Default:* 4

The priority for the restore, hooks, and account registration.

---

### CertbotAuthenticatorConfig <a name="CertbotAuthenticatorConfig" id="shady-island.configuration.CertbotAuthenticatorConfig"></a>

What an authenticator contributes to the add-on's scripts.

#### Initializer <a name="Initializer" id="shady-island.configuration.CertbotAuthenticatorConfig.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const certbotAuthenticatorConfig: configuration.CertbotAuthenticatorConfig = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.CertbotAuthenticatorConfig.property.arguments">arguments</a></code> | <code>string[]</code> | Arguments appended to `certbot certonly`. |
| <code><a href="#shady-island.configuration.CertbotAuthenticatorConfig.property.setupCommands">setupCommands</a></code> | <code>string[]</code> | Commands for the setup script, run after the restore. |

---

##### `arguments`<sup>Required</sup> <a name="arguments" id="shady-island.configuration.CertbotAuthenticatorConfig.property.arguments"></a>

```typescript
public readonly arguments: string[];
```

- *Type:* string[]

Arguments appended to `certbot certonly`.

Each entry is single-quoted and reaches Certbot as exactly one argument,
so a flag and its value go in separate entries.

---

##### `setupCommands`<sup>Optional</sup> <a name="setupCommands" id="shady-island.configuration.CertbotAuthenticatorConfig.property.setupCommands"></a>

```typescript
public readonly setupCommands: string[];
```

- *Type:* string[]
- *Default:* No commands

Commands for the setup script, run after the restore.

They run under `umask 0022`, inside the setup script's subshell. A
failing command doesn't stop the script by itself; end it with
`|| exit 1` to skip the rest of the setup.

---

### CertbotBackupOptions <a name="CertbotBackupOptions" id="shady-island.configuration.CertbotBackupOptions"></a>

Where the add-on backs up and restores Certbot's state.

#### Initializer <a name="Initializer" id="shady-island.configuration.CertbotBackupOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const certbotBackupOptions: configuration.CertbotBackupOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.CertbotBackupOptions.property.bucket">bucket</a></code> | <code>aws-cdk-lib.aws_s3.IBucket</code> | The bucket that holds the backup. |
| <code><a href="#shady-island.configuration.CertbotBackupOptions.property.key">key</a></code> | <code>string</code> | The object key of the backup tarball. |

---

##### `bucket`<sup>Required</sup> <a name="bucket" id="shady-island.configuration.CertbotBackupOptions.property.bucket"></a>

```typescript
public readonly bucket: IBucket;
```

- *Type:* aws-cdk-lib.aws_s3.IBucket

The bucket that holds the backup.

The backup contains private keys. The bucket should block all public
access, use SSE-KMS default encryption, and have versioning enabled. An
imported bucket encrypted with a customer managed key must be given its
`encryptionKey`, or the instance gets no KMS grant.

---

##### `key`<sup>Optional</sup> <a name="key" id="shady-island.configuration.CertbotBackupOptions.property.key"></a>

```typescript
public readonly key: string;
```

- *Type:* string
- *Default:* "letsencrypt/backup.tar.gz"

The object key of the backup tarball.

The backup holds every certificate on the instance. Use a different key
for each instance to keep several backups in one bucket.

---

### CertbotCertificateOptions <a name="CertbotCertificateOptions" id="shady-island.configuration.CertbotCertificateOptions"></a>

A certificate for `CertbotAddOn` to obtain and renew.

#### Initializer <a name="Initializer" id="shady-island.configuration.CertbotCertificateOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const certbotCertificateOptions: configuration.CertbotCertificateOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.CertbotCertificateOptions.property.authenticator">authenticator</a></code> | <code><a href="#shady-island.configuration.ICertbotAuthenticator">ICertbotAuthenticator</a></code> | How control of the domains is proven. |
| <code><a href="#shady-island.configuration.CertbotCertificateOptions.property.domains">domains</a></code> | <code>string[]</code> | The certificate's domains. |

---

##### `authenticator`<sup>Required</sup> <a name="authenticator" id="shady-island.configuration.CertbotCertificateOptions.property.authenticator"></a>

```typescript
public readonly authenticator: ICertbotAuthenticator;
```

- *Type:* <a href="#shady-island.configuration.ICertbotAuthenticator">ICertbotAuthenticator</a>

How control of the domains is proven.

---

##### `domains`<sup>Required</sup> <a name="domains" id="shady-island.configuration.CertbotCertificateOptions.property.domains"></a>

```typescript
public readonly domains: string[];
```

- *Type:* string[]

The certificate's domains.

The first one, without any leading `*.`, names the certificate, so its
files are under `/etc/letsencrypt/live/<name>/`.

---

### ElasticBlockStoreAddOnProps <a name="ElasticBlockStoreAddOnProps" id="shady-island.configuration.ElasticBlockStoreAddOnProps"></a>

Constructor properties for `ElasticBlockStoreAddOn`.

#### Initializer <a name="Initializer" id="shady-island.configuration.ElasticBlockStoreAddOnProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const elasticBlockStoreAddOnProps: configuration.ElasticBlockStoreAddOnProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.priority">priority</a></code> | <code>number</code> | The priority for the script added by this add-on. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.chgrp">chgrp</a></code> | <code>string</code> | The intended Linux group name or ID of the group of the mounted directory. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.chmod">chmod</a></code> | <code>number</code> | The intended file mode of the mounted directory. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.chown">chown</a></code> | <code>string</code> | The intended Linux username or ID of the owner of the mounted directory. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.filesystem">filesystem</a></code> | <code><a href="#shady-island.configuration.FormatOptions">FormatOptions</a></code> | The filesystem to create if the volume is blank. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.deviceName">deviceName</a></code> | <code>string</code> | The device name passed to `attach-volume`, from `/dev/xvdf` to `/dev/xvdp`. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps.property.mountOptions">mountOptions</a></code> | <code>string[]</code> | The mount options, written to the fourth field of `fstab`. |

---

##### `priority`<sup>Optional</sup> <a name="priority" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.priority"></a>

```typescript
public readonly priority: number;
```

- *Type:* number

The priority for the script added by this add-on.

---

##### `chgrp`<sup>Optional</sup> <a name="chgrp" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.chgrp"></a>

```typescript
public readonly chgrp: string;
```

- *Type:* string
- *Default:* No chgrp command is executed

The intended Linux group name or ID of the group of the mounted directory.

---

##### `chmod`<sup>Optional</sup> <a name="chmod" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.chmod"></a>

```typescript
public readonly chmod: number;
```

- *Type:* number
- *Default:* No chmod command is executed

The intended file mode of the mounted directory.

Write the mode's digits as a decimal number, e.g. `2775` for
`rwxrwsr-x`. The digits are passed to `chmod` as written, so don't use an
octal literal such as `0o2775`.

---

##### `chown`<sup>Optional</sup> <a name="chown" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.chown"></a>

```typescript
public readonly chown: string;
```

- *Type:* string
- *Default:* No chown command is executed

The intended Linux username or ID of the owner of the mounted directory.

---

##### `filesystem`<sup>Required</sup> <a name="filesystem" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.filesystem"></a>

```typescript
public readonly filesystem: FormatOptions;
```

- *Type:* <a href="#shady-island.configuration.FormatOptions">FormatOptions</a>

The filesystem to create if the volume is blank.

A volume that already has a filesystem is never formatted.

---

##### `deviceName`<sup>Optional</sup> <a name="deviceName" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.deviceName"></a>

```typescript
public readonly deviceName: string;
```

- *Type:* string
- *Default:* "/dev/xvdf"

The device name passed to `attach-volume`, from `/dev/xvdf` to `/dev/xvdp`.

On Xen instances, the volume appears at this path. On Nitro instances,
the volume is found by its ID instead, and this name is only recorded by
EC2.

On every instance type, EC2 rejects a name that's already in use on the
instance. If an instance has several volumes, give each its own name.

Names such as `/dev/sdf` aren't supported, because on Xen instances the
volume can appear as `/dev/xvdf` instead.

---

##### `mountOptions`<sup>Optional</sup> <a name="mountOptions" id="shady-island.configuration.ElasticBlockStoreAddOnProps.property.mountOptions"></a>

```typescript
public readonly mountOptions: string[];
```

- *Type:* string[]
- *Default:* ["defaults", "nofail"]

The mount options, written to the fourth field of `fstab`.

Without `nofail`, an instance whose volume is missing at boot waits 90
seconds, then enters emergency mode and becomes unreachable. With it,
boot continues and the mount point is an empty directory on the root
volume, so units that use the volume should declare
`RequiresMountsFor=` on the mount point.

An option can't contain whitespace, a comma, `"`, `$`, `` ` ``, or `\`.

---

### ElasticFileSystemAddOnProps <a name="ElasticFileSystemAddOnProps" id="shady-island.configuration.ElasticFileSystemAddOnProps"></a>

Constructor properties for ElasticFileSystemAddOn.

#### Initializer <a name="Initializer" id="shady-island.configuration.ElasticFileSystemAddOnProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const elasticFileSystemAddOnProps: configuration.ElasticFileSystemAddOnProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOnProps.property.priority">priority</a></code> | <code>number</code> | The priority for the script added by this add-on. |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOnProps.property.chgrp">chgrp</a></code> | <code>string</code> | The intended Linux group name or ID of the group of the mounted directory. |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOnProps.property.chmod">chmod</a></code> | <code>number</code> | The intended file mode of the mounted directory. |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOnProps.property.chown">chown</a></code> | <code>string</code> | The intended Linux username or ID of the owner of the mounted directory. |

---

##### `priority`<sup>Optional</sup> <a name="priority" id="shady-island.configuration.ElasticFileSystemAddOnProps.property.priority"></a>

```typescript
public readonly priority: number;
```

- *Type:* number

The priority for the script added by this add-on.

---

##### `chgrp`<sup>Optional</sup> <a name="chgrp" id="shady-island.configuration.ElasticFileSystemAddOnProps.property.chgrp"></a>

```typescript
public readonly chgrp: string;
```

- *Type:* string
- *Default:* No chgrp command is executed

The intended Linux group name or ID of the group of the mounted directory.

---

##### `chmod`<sup>Optional</sup> <a name="chmod" id="shady-island.configuration.ElasticFileSystemAddOnProps.property.chmod"></a>

```typescript
public readonly chmod: number;
```

- *Type:* number
- *Default:* No chmod command is executed

The intended file mode of the mounted directory.

Write the mode's digits as a decimal number, e.g. `2775` for
`rwxrwsr-x`. The digits are passed to `chmod` as written, so don't use an
octal literal such as `0o2775`.

---

##### `chown`<sup>Optional</sup> <a name="chown" id="shady-island.configuration.ElasticFileSystemAddOnProps.property.chown"></a>

```typescript
public readonly chown: string;
```

- *Type:* string
- *Default:* No chown command is executed

The intended Linux username or ID of the owner of the mounted directory.

---

### FileSystemOptions <a name="FileSystemOptions" id="shady-island.configuration.FileSystemOptions"></a>

Common properties for filesystem options.

#### Initializer <a name="Initializer" id="shady-island.configuration.FileSystemOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const fileSystemOptions: configuration.FileSystemOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.FileSystemOptions.property.chgrp">chgrp</a></code> | <code>string</code> | The intended Linux group name or ID of the group of the mounted directory. |
| <code><a href="#shady-island.configuration.FileSystemOptions.property.chmod">chmod</a></code> | <code>number</code> | The intended file mode of the mounted directory. |
| <code><a href="#shady-island.configuration.FileSystemOptions.property.chown">chown</a></code> | <code>string</code> | The intended Linux username or ID of the owner of the mounted directory. |

---

##### `chgrp`<sup>Optional</sup> <a name="chgrp" id="shady-island.configuration.FileSystemOptions.property.chgrp"></a>

```typescript
public readonly chgrp: string;
```

- *Type:* string
- *Default:* No chgrp command is executed

The intended Linux group name or ID of the group of the mounted directory.

---

##### `chmod`<sup>Optional</sup> <a name="chmod" id="shady-island.configuration.FileSystemOptions.property.chmod"></a>

```typescript
public readonly chmod: number;
```

- *Type:* number
- *Default:* No chmod command is executed

The intended file mode of the mounted directory.

Write the mode's digits as a decimal number, e.g. `2775` for
`rwxrwsr-x`. The digits are passed to `chmod` as written, so don't use an
octal literal such as `0o2775`.

---

##### `chown`<sup>Optional</sup> <a name="chown" id="shady-island.configuration.FileSystemOptions.property.chown"></a>

```typescript
public readonly chown: string;
```

- *Type:* string
- *Default:* No chown command is executed

The intended Linux username or ID of the owner of the mounted directory.

---

### FormatOptions <a name="FormatOptions" id="shady-island.configuration.FormatOptions"></a>

Options for formatting a blank volume.

#### Initializer <a name="Initializer" id="shady-island.configuration.FormatOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const formatOptions: configuration.FormatOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.FormatOptions.property.type">type</a></code> | <code><a href="#shady-island.configuration.FileSystemType">FileSystemType</a></code> | The filesystem to create. |
| <code><a href="#shady-island.configuration.FormatOptions.property.mkfsOptions">mkfsOptions</a></code> | <code>string[]</code> | Extra arguments passed to `mkfs`, before the device. |

---

##### `type`<sup>Required</sup> <a name="type" id="shady-island.configuration.FormatOptions.property.type"></a>

```typescript
public readonly type: FileSystemType;
```

- *Type:* <a href="#shady-island.configuration.FileSystemType">FileSystemType</a>

The filesystem to create.

---

##### `mkfsOptions`<sup>Optional</sup> <a name="mkfsOptions" id="shady-island.configuration.FormatOptions.property.mkfsOptions"></a>

```typescript
public readonly mkfsOptions: string[];
```

- *Type:* string[]
- *Default:* No extra arguments

Extra arguments passed to `mkfs`, before the device.

Each entry is quoted and passed to `mkfs` as exactly one argument, so put
a flag and its value in separate entries: `["-L", "app files"]`, not
`["-L app files"]`. The shell doesn't interpret anything in an entry.

To label the filesystem, pass the flag for its type here, e.g.
`["-L", "data"]` for ext4, xfs, or btrfs. Volumes are mounted by UUID,
so a label is never required.

---

### InstallAptPackagesOptions <a name="InstallAptPackagesOptions" id="shady-island.configuration.InstallAptPackagesOptions"></a>

Constructor properties for AptPackagesAddOn.

#### Initializer <a name="Initializer" id="shady-island.configuration.InstallAptPackagesOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const installAptPackagesOptions: configuration.InstallAptPackagesOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.InstallAptPackagesOptions.property.autoRemove">autoRemove</a></code> | <code>boolean</code> | Whether to run apt autoremove after installation finishes. |
| <code><a href="#shady-island.configuration.InstallAptPackagesOptions.property.repositories">repositories</a></code> | <code>string[]</code> | Additional Apt Repositories to enable using add-apt-repository. |

---

##### `autoRemove`<sup>Optional</sup> <a name="autoRemove" id="shady-island.configuration.InstallAptPackagesOptions.property.autoRemove"></a>

```typescript
public readonly autoRemove: boolean;
```

- *Type:* boolean
- *Default:* true

Whether to run apt autoremove after installation finishes.

---

##### `repositories`<sup>Optional</sup> <a name="repositories" id="shady-island.configuration.InstallAptPackagesOptions.property.repositories"></a>

```typescript
public readonly repositories: string[];
```

- *Type:* string[]

Additional Apt Repositories to enable using add-apt-repository.

Each entry is double-quoted, so it can contain shell expansions, such as
`$(lsb_release -cs)`.

---

### OutputFileOptions <a name="OutputFileOptions" id="shady-island.configuration.OutputFileOptions"></a>

Options for the `ShellCommands.outputFile` method.

#### Initializer <a name="Initializer" id="shady-island.configuration.OutputFileOptions.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const outputFileOptions: configuration.OutputFileOptions = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.OutputFileOptions.property.delimiter">delimiter</a></code> | <code>string</code> | The bash heredoc delimiter. |
| <code><a href="#shady-island.configuration.OutputFileOptions.property.substitution">substitution</a></code> | <code>boolean</code> | Use `true` to enable variable and command substitution inside the heredoc. |

---

##### `delimiter`<sup>Optional</sup> <a name="delimiter" id="shady-island.configuration.OutputFileOptions.property.delimiter"></a>

```typescript
public readonly delimiter: string;
```

- *Type:* string
- *Default:* END_OF_FILE

The bash heredoc delimiter.

---

##### `substitution`<sup>Optional</sup> <a name="substitution" id="shady-island.configuration.OutputFileOptions.property.substitution"></a>

```typescript
public readonly substitution: boolean;
```

- *Type:* boolean
- *Default:* disabled

Use `true` to enable variable and command substitution inside the heredoc.

---

### SecretFilesAddOnProps <a name="SecretFilesAddOnProps" id="shady-island.configuration.SecretFilesAddOnProps"></a>

Constructor properties for `SecretFilesAddOn`.

#### Initializer <a name="Initializer" id="shady-island.configuration.SecretFilesAddOnProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const secretFilesAddOnProps: configuration.SecretFilesAddOnProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.SecretFilesAddOnProps.property.priority">priority</a></code> | <code>number</code> | The priority for the script added by this add-on. |
| <code><a href="#shady-island.configuration.SecretFilesAddOnProps.property.directory">directory</a></code> | <code>string</code> | The absolute path of the directory that contains the secret files. |
| <code><a href="#shady-island.configuration.SecretFilesAddOnProps.property.lifetime">lifetime</a></code> | <code>aws-cdk-lib.Duration</code> | How often to fetch the secrets again after boot. |
| <code><a href="#shady-island.configuration.SecretFilesAddOnProps.property.requiredBy">requiredBy</a></code> | <code>string[]</code> | The systemd units that depend on the fetched secrets, e.g. `nginx.service`. |
| <code><a href="#shady-island.configuration.SecretFilesAddOnProps.property.unitName">unitName</a></code> | <code>string</code> | The name of the systemd unit that fetches the secrets, without `.service`. |

---

##### `priority`<sup>Optional</sup> <a name="priority" id="shady-island.configuration.SecretFilesAddOnProps.property.priority"></a>

```typescript
public readonly priority: number;
```

- *Type:* number

The priority for the script added by this add-on.

---

##### `directory`<sup>Optional</sup> <a name="directory" id="shady-island.configuration.SecretFilesAddOnProps.property.directory"></a>

```typescript
public readonly directory: string;
```

- *Type:* string
- *Default:* "/run/secrets"

The absolute path of the directory that contains the secret files.

It's a good idea to use `tmpfs` for this directory to ensure secrets are
never written to persistent storage.

---

##### `lifetime`<sup>Optional</sup> <a name="lifetime" id="shady-island.configuration.SecretFilesAddOnProps.property.lifetime"></a>

```typescript
public readonly lifetime: Duration;
```

- *Type:* aws-cdk-lib.Duration
- *Default:* No timer; secrets are fetched once per boot

How often to fetch the secrets again after boot.

When set, a systemd timer re-runs the fetch every `lifetime`, with up to
10% random delay capped at five minutes. A failed refresh leaves the
previous files in place. The refresh doesn't reload or restart any
service; to reload a service whose file changed, install a systemd
`.path` unit with `PathChanged=` set to the file, and a oneshot service
of the same name that runs `systemctl try-reload-or-restart`.

---

##### `requiredBy`<sup>Optional</sup> <a name="requiredBy" id="shady-island.configuration.SecretFilesAddOnProps.property.requiredBy"></a>

```typescript
public readonly requiredBy: string[];
```

- *Type:* string[]
- *Default:* No units

The systemd units that depend on the fetched secrets, e.g. `nginx.service`.

The fetch unit gets `Before=` and `RequiredBy=` for each of these units,
so it runs before them on every boot. On first boot, any of these units
that are already running are restarted after the secrets are fetched.

---

##### `unitName`<sup>Optional</sup> <a name="unitName" id="shady-island.configuration.SecretFilesAddOnProps.property.unitName"></a>

```typescript
public readonly unitName: string;
```

- *Type:* string
- *Default:* "secrets"

The name of the systemd unit that fetches the secrets, without `.service`.

The name must be unique on the instance, so that several of these add-ons
can be registered with one `Starter`. It must also differ from your own
units' names, because this add-on writes
`/etc/systemd/system/<unitName>.service`, and `<unitName>-refresh.service`
and `<unitName>-refresh.timer` when `lifetime` is set.

The filenames of the fetch scripts written to
`/usr/local/libexec/shady-island` include the unit name.

---

### SinglePriorityProps <a name="SinglePriorityProps" id="shady-island.configuration.SinglePriorityProps"></a>

Properties for starter add-ons that add a single script.

#### Initializer <a name="Initializer" id="shady-island.configuration.SinglePriorityProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const singlePriorityProps: configuration.SinglePriorityProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.SinglePriorityProps.property.priority">priority</a></code> | <code>number</code> | The priority for the script added by this add-on. |

---

##### `priority`<sup>Optional</sup> <a name="priority" id="shady-island.configuration.SinglePriorityProps.property.priority"></a>

```typescript
public readonly priority: number;
```

- *Type:* number

The priority for the script added by this add-on.

---

### StandaloneAuthenticatorProps <a name="StandaloneAuthenticatorProps" id="shady-island.configuration.StandaloneAuthenticatorProps"></a>

Configuration properties for `CertbotAuthenticator.standalone`.

#### Initializer <a name="Initializer" id="shady-island.configuration.StandaloneAuthenticatorProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const standaloneAuthenticatorProps: configuration.StandaloneAuthenticatorProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.StandaloneAuthenticatorProps.property.openIngress">openIngress</a></code> | <code>boolean</code> | Whether to allow inbound TCP 80 from any IPv4 or IPv6 address. |

---

##### `openIngress`<sup>Optional</sup> <a name="openIngress" id="shady-island.configuration.StandaloneAuthenticatorProps.property.openIngress"></a>

```typescript
public readonly openIngress: boolean;
```

- *Type:* boolean
- *Default:* true

Whether to allow inbound TCP 80 from any IPv4 or IPv6 address.

Let's Encrypt validates from several unpublished locations, and renewals
happen at random times, so the port can't be narrowed or opened only
during issuance. Set this to `false` to manage the security group
yourself. Host firewall rules, such as `InstanceFirewallAddOn`, are never
changed.

---

### UpdateRoute53AddOnProps <a name="UpdateRoute53AddOnProps" id="shady-island.configuration.UpdateRoute53AddOnProps"></a>

Constructor properties for UpdateRoute53AddOn.

#### Initializer <a name="Initializer" id="shady-island.configuration.UpdateRoute53AddOnProps.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

const updateRoute53AddOnProps: configuration.UpdateRoute53AddOnProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOnProps.property.priority">priority</a></code> | <code>number</code> | The priority for the script added by this add-on. |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOnProps.property.ipv4">ipv4</a></code> | <code>boolean</code> | Whether to create/update an "A" record for the instance. |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOnProps.property.ipv6">ipv6</a></code> | <code>boolean</code> | Whether to create/update an "AAAA" record for the instance. |

---

##### `priority`<sup>Optional</sup> <a name="priority" id="shady-island.configuration.UpdateRoute53AddOnProps.property.priority"></a>

```typescript
public readonly priority: number;
```

- *Type:* number

The priority for the script added by this add-on.

---

##### `ipv4`<sup>Optional</sup> <a name="ipv4" id="shady-island.configuration.UpdateRoute53AddOnProps.property.ipv4"></a>

```typescript
public readonly ipv4: boolean;
```

- *Type:* boolean
- *Default:* true

Whether to create/update an "A" record for the instance.

---

##### `ipv6`<sup>Optional</sup> <a name="ipv6" id="shady-island.configuration.UpdateRoute53AddOnProps.property.ipv6"></a>

```typescript
public readonly ipv6: boolean;
```

- *Type:* boolean
- *Default:* false

Whether to create/update an "AAAA" record for the instance.

---

## Classes <a name="Classes" id="Classes"></a>

### BucketSyncAddOn <a name="BucketSyncAddOn" id="shady-island.configuration.BucketSyncAddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

An add-on that synchronizes files from S3 to directories on the instance.

This add-on also grants read access to the bucket.

#### Initializers <a name="Initializers" id="shady-island.configuration.BucketSyncAddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.BucketSyncAddOn(bucket: IBucket, destinations: {[ key: string ]: string}, props?: SinglePriorityProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.BucketSyncAddOn.Initializer.parameter.bucket">bucket</a></code> | <code>aws-cdk-lib.aws_s3.IBucket</code> | - The S3 bucket from which files can be downloaded. |
| <code><a href="#shady-island.configuration.BucketSyncAddOn.Initializer.parameter.destinations">destinations</a></code> | <code>{[ key: string ]: string}</code> | - An object where keys are S3 object key prefixes and values are filesystem directories. |
| <code><a href="#shady-island.configuration.BucketSyncAddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.SinglePriorityProps">SinglePriorityProps</a></code> | - Optional configuration properties. |

---

##### `bucket`<sup>Required</sup> <a name="bucket" id="shady-island.configuration.BucketSyncAddOn.Initializer.parameter.bucket"></a>

- *Type:* aws-cdk-lib.aws_s3.IBucket

The S3 bucket from which files can be downloaded.

---

##### `destinations`<sup>Required</sup> <a name="destinations" id="shady-island.configuration.BucketSyncAddOn.Initializer.parameter.destinations"></a>

- *Type:* {[ key: string ]: string}

An object where keys are S3 object key prefixes and values are filesystem directories.

---

##### `props`<sup>Optional</sup> <a name="props" id="shady-island.configuration.BucketSyncAddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.SinglePriorityProps">SinglePriorityProps</a>

Optional configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.BucketSyncAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.BucketSyncAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.BucketSyncAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




### CertbotAddOn <a name="CertbotAddOn" id="shady-island.configuration.CertbotAddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

Obtains and renews Let's Encrypt certificates with Certbot.

Each certificate is named after its first domain, without any leading
`*.`, so its files are under `/etc/letsencrypt/live/<name>/`. With
`backup`, Certbot's state is restored from S3 on boot and uploaded after
each new or renewed certificate, so a replacement instance reuses the
account and certificates instead of requesting new ones. A restored
certificate is replaced if its domains changed or it's due for renewal; if
that fails, the restored one stays in use. Changing a certificate's
authenticator doesn't update a restored certificate's renewal settings; run
`certbot reconfigure` on the instance to do that.

A `Starter` supports only one `CertbotAddOn`. A second one would delete the
first one's deploy hooks and restore over its state; list every certificate
in one add-on instead.

Certbot must already be installed when the setup script runs, and its
renewal timer must be enabled; this add-on does neither. Install both in
the AMI, or from an earlier script with `starter.addScript` and a priority
lower than `setupPriority`.

This add-on was designed for single instances, such as an auto-scaling group
with a maximum desired count of 1. If you must apply this add-on to multiple
instances, use a different backup bucket for each.

#### Initializers <a name="Initializers" id="shady-island.configuration.CertbotAddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.CertbotAddOn(props: CertbotAddOnProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.CertbotAddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.CertbotAddOnProps">CertbotAddOnProps</a></code> | - Configuration properties. |

---

##### `props`<sup>Required</sup> <a name="props" id="shady-island.configuration.CertbotAddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.CertbotAddOnProps">CertbotAddOnProps</a>

Configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.CertbotAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.CertbotAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.CertbotAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




### CertbotAuthenticator <a name="CertbotAuthenticator" id="shady-island.configuration.CertbotAuthenticator"></a>

- *Implements:* <a href="#shady-island.configuration.ICertbotAuthenticator">ICertbotAuthenticator</a>

The built-in Certbot authenticators.

#### Initializers <a name="Initializers" id="shady-island.configuration.CertbotAuthenticator.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.CertbotAuthenticator()
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.CertbotAuthenticator.bind">bind</a></code> | Prepares the authenticator for an add-on's certificate. |

---

##### `bind` <a name="bind" id="shady-island.configuration.CertbotAuthenticator.bind"></a>

```typescript
public bind(starter: Starter, domains: string[]): CertbotAuthenticatorConfig
```

Prepares the authenticator for an add-on's certificate.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.CertbotAuthenticator.bind.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

The starter being configured.

---

###### `domains`<sup>Required</sup> <a name="domains" id="shady-island.configuration.CertbotAuthenticator.bind.parameter.domains"></a>

- *Type:* string[]

The certificate's domains, in order.

---

#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.CertbotAuthenticator.route53">route53</a></code> | Proves control with `dns-01` TXT records in a Route 53 hosted zone. |
| <code><a href="#shady-island.configuration.CertbotAuthenticator.standalone">standalone</a></code> | Proves control with `http-01`, using Certbot's own web server on port 80. |
| <code><a href="#shady-island.configuration.CertbotAuthenticator.webroot">webroot</a></code> | Proves control with `http-01` challenge files in a web server's webroot. |

---

##### `route53` <a name="route53" id="shady-island.configuration.CertbotAuthenticator.route53"></a>

```typescript
import { configuration } from 'shady-island'

configuration.CertbotAuthenticator.route53(zone: IHostedZone)
```

Proves control with `dns-01` TXT records in a Route 53 hosted zone.

Requires the `certbot-dns-route53` plugin. Supports wildcard domains, and
doesn't need DNS for the domains to point at the instance.

###### `zone`<sup>Required</sup> <a name="zone" id="shady-island.configuration.CertbotAuthenticator.route53.parameter.zone"></a>

- *Type:* aws-cdk-lib.aws_route53.IHostedZone

The hosted zone that contains every domain.

---

##### `standalone` <a name="standalone" id="shady-island.configuration.CertbotAuthenticator.standalone"></a>

```typescript
import { configuration } from 'shady-island'

configuration.CertbotAuthenticator.standalone(props?: StandaloneAuthenticatorProps)
```

Proves control with `http-01`, using Certbot's own web server on port 80.

Port 80 must be free during issuance and every renewal, so hosts with a
web server should use `webroot` instead. Wildcard domains aren't
supported.

###### `props`<sup>Optional</sup> <a name="props" id="shady-island.configuration.CertbotAuthenticator.standalone.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.StandaloneAuthenticatorProps">StandaloneAuthenticatorProps</a>

Configuration properties.

---

##### `webroot` <a name="webroot" id="shady-island.configuration.CertbotAuthenticator.webroot"></a>

```typescript
import { configuration } from 'shady-island'

configuration.CertbotAuthenticator.webroot(path: string)
```

Proves control with `http-01` challenge files in a web server's webroot.

The web server must serve `/.well-known/acme-challenge/` from `path` on
port 80 and be running before the add-on's issue script. The setup script
creates `path` if it's missing. Wildcard domains aren't supported.

###### `path`<sup>Required</sup> <a name="path" id="shady-island.configuration.CertbotAuthenticator.webroot.parameter.path"></a>

- *Type:* string

The absolute path of the webroot directory.

---



### ElasticBlockStoreAddOn <a name="ElasticBlockStoreAddOn" id="shady-island.configuration.ElasticBlockStoreAddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

An add-on that attaches an EBS volume, formats it if blank, and mounts it.

On first boot, the instance attaches the volume to itself, waiting for any
previous instance to release it. If the volume is blank, meaning that
no filesystem is found and its first MiB is all zeros, it is formatted, and
then `chown`, `chgrp`, and `chmod` are applied to the mount
point. The volume is mounted by UUID with an `fstab` entry, so it stays
mounted after a reboot or a stop and start.

This add-on is designed for an Auto Scaling group with a maximum capacity
of one, whose subnets are all in the volume's Availability Zone, and whose
update policy terminates the old instance before launching its
replacement. The `mkfs` program for the filesystem must be installed.

This add-on also grants permission to attach the volume, including KMS
access when the volume has an `encryptionKey`. A volume imported with
`Volume.fromVolumeAttributes` must be given its `encryptionKey` if it uses
a customer managed key, or attaching it fails at boot.

#### Initializers <a name="Initializers" id="shady-island.configuration.ElasticBlockStoreAddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.ElasticBlockStoreAddOn(volume: IVolume, mountPoint: string, props: ElasticBlockStoreAddOnProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOn.Initializer.parameter.volume">volume</a></code> | <code>aws-cdk-lib.aws_ec2.IVolume</code> | - The volume to attach. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOn.Initializer.parameter.mountPoint">mountPoint</a></code> | <code>string</code> | - The absolute path to mount the volume at. |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.ElasticBlockStoreAddOnProps">ElasticBlockStoreAddOnProps</a></code> | - Configuration properties. |

---

##### `volume`<sup>Required</sup> <a name="volume" id="shady-island.configuration.ElasticBlockStoreAddOn.Initializer.parameter.volume"></a>

- *Type:* aws-cdk-lib.aws_ec2.IVolume

The volume to attach.

---

##### `mountPoint`<sup>Required</sup> <a name="mountPoint" id="shady-island.configuration.ElasticBlockStoreAddOn.Initializer.parameter.mountPoint"></a>

- *Type:* string

The absolute path to mount the volume at.

---

##### `props`<sup>Required</sup> <a name="props" id="shady-island.configuration.ElasticBlockStoreAddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.ElasticBlockStoreAddOnProps">ElasticBlockStoreAddOnProps</a>

Configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.ElasticBlockStoreAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.ElasticBlockStoreAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.ElasticBlockStoreAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




### ElasticFileSystemAddOn <a name="ElasticFileSystemAddOn" id="shady-island.configuration.ElasticFileSystemAddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

An add-on that configures a mount point for an EFS filesystem.

This add-on will produce a startup script to:
- Create the mount directory
- Mount the NFS filesystem to the mount point
- Optionally change the mode or ownership of the mount point

This visitor also configures the Security Groups on both ends.

#### Initializers <a name="Initializers" id="shady-island.configuration.ElasticFileSystemAddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.ElasticFileSystemAddOn(filesystem: IFileSystem, destination: string, props?: ElasticFileSystemAddOnProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOn.Initializer.parameter.filesystem">filesystem</a></code> | <code>aws-cdk-lib.aws_efs.IFileSystem</code> | - The elastic filesystem to mount. |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOn.Initializer.parameter.destination">destination</a></code> | <code>string</code> | - The directory to use as the mount point. |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.ElasticFileSystemAddOnProps">ElasticFileSystemAddOnProps</a></code> | - Optional configuration properties. |

---

##### `filesystem`<sup>Required</sup> <a name="filesystem" id="shady-island.configuration.ElasticFileSystemAddOn.Initializer.parameter.filesystem"></a>

- *Type:* aws-cdk-lib.aws_efs.IFileSystem

The elastic filesystem to mount.

---

##### `destination`<sup>Required</sup> <a name="destination" id="shady-island.configuration.ElasticFileSystemAddOn.Initializer.parameter.destination"></a>

- *Type:* string

The directory to use as the mount point.

---

##### `props`<sup>Optional</sup> <a name="props" id="shady-island.configuration.ElasticFileSystemAddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.ElasticFileSystemAddOnProps">ElasticFileSystemAddOnProps</a>

Optional configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.ElasticFileSystemAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.ElasticFileSystemAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.ElasticFileSystemAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




### FileSystemType <a name="FileSystemType" id="shady-island.configuration.FileSystemType"></a>

A filesystem type that `mkfs -t` can create and `fstab` can mount.

Common types are available as constants. Any other type the instance
supports can be named with `FileSystemType.of`. ZFS is not supported,
because it is created with `zpool create`, not `mkfs -t`.


#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.FileSystemType.of">of</a></code> | A filesystem type with no constant, such as `f2fs`. |

---

##### `of` <a name="of" id="shady-island.configuration.FileSystemType.of"></a>

```typescript
import { configuration } from 'shady-island'

configuration.FileSystemType.of(name: string)
```

A filesystem type with no constant, such as `f2fs`.

###### `name`<sup>Required</sup> <a name="name" id="shady-island.configuration.FileSystemType.of.parameter.name"></a>

- *Type:* string

The type name accepted by `mkfs -t` and `fstab`.

---

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.FileSystemType.property.name">name</a></code> | <code>string</code> | - The type name accepted by `mkfs -t` and `fstab`. |

---

##### `name`<sup>Required</sup> <a name="name" id="shady-island.configuration.FileSystemType.property.name"></a>

```typescript
public readonly name: string;
```

- *Type:* string

The type name accepted by `mkfs -t` and `fstab`.

---

#### Constants <a name="Constants" id="Constants"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.FileSystemType.property.BTRFS">BTRFS</a></code> | <code><a href="#shady-island.configuration.FileSystemType">FileSystemType</a></code> | The Btrfs filesystem. |
| <code><a href="#shady-island.configuration.FileSystemType.property.EXT4">EXT4</a></code> | <code><a href="#shady-island.configuration.FileSystemType">FileSystemType</a></code> | The ext4 filesystem, the default on Debian and Ubuntu. |
| <code><a href="#shady-island.configuration.FileSystemType.property.XFS">XFS</a></code> | <code><a href="#shady-island.configuration.FileSystemType">FileSystemType</a></code> | The XFS filesystem, the default on Amazon Linux and RHEL. |

---

##### `BTRFS`<sup>Required</sup> <a name="BTRFS" id="shady-island.configuration.FileSystemType.property.BTRFS"></a>

```typescript
public readonly BTRFS: FileSystemType;
```

- *Type:* <a href="#shady-island.configuration.FileSystemType">FileSystemType</a>

The Btrfs filesystem.

---

##### `EXT4`<sup>Required</sup> <a name="EXT4" id="shady-island.configuration.FileSystemType.property.EXT4"></a>

```typescript
public readonly EXT4: FileSystemType;
```

- *Type:* <a href="#shady-island.configuration.FileSystemType">FileSystemType</a>

The ext4 filesystem, the default on Debian and Ubuntu.

---

##### `XFS`<sup>Required</sup> <a name="XFS" id="shady-island.configuration.FileSystemType.property.XFS"></a>

```typescript
public readonly XFS: FileSystemType;
```

- *Type:* <a href="#shady-island.configuration.FileSystemType">FileSystemType</a>

The XFS filesystem, the default on Amazon Linux and RHEL.

---

### InstanceFirewall <a name="InstanceFirewall" id="shady-island.configuration.InstanceFirewall"></a>

Produces the appropriate commands to configure an on-instance firewall.

#### Initializers <a name="Initializers" id="shady-island.configuration.InstanceFirewall.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.InstanceFirewall()
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |

---


#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.InstanceFirewall.iptables">iptables</a></code> | Define an instance firewall using iptables/ip6tables. |

---

##### `iptables` <a name="iptables" id="shady-island.configuration.InstanceFirewall.iptables"></a>

```typescript
import { configuration } from 'shady-island'

configuration.InstanceFirewall.iptables()
```

Define an instance firewall using iptables/ip6tables.



### InstanceFirewallAddOn <a name="InstanceFirewallAddOn" id="shady-island.configuration.InstanceFirewallAddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

An add-on that configures an on-instance firewall.

#### Initializers <a name="Initializers" id="shady-island.configuration.InstanceFirewallAddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.InstanceFirewallAddOn(rules: IFirewallRules, props?: SinglePriorityProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.InstanceFirewallAddOn.Initializer.parameter.rules">rules</a></code> | <code><a href="#shady-island.configuration.IFirewallRules">IFirewallRules</a></code> | - The instance firewall rules. |
| <code><a href="#shady-island.configuration.InstanceFirewallAddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.SinglePriorityProps">SinglePriorityProps</a></code> | - Optional configuration properties. |

---

##### `rules`<sup>Required</sup> <a name="rules" id="shady-island.configuration.InstanceFirewallAddOn.Initializer.parameter.rules"></a>

- *Type:* <a href="#shady-island.configuration.IFirewallRules">IFirewallRules</a>

The instance firewall rules.

---

##### `props`<sup>Optional</sup> <a name="props" id="shady-island.configuration.InstanceFirewallAddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.SinglePriorityProps">SinglePriorityProps</a>

Optional configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.InstanceFirewallAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.InstanceFirewallAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.InstanceFirewallAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




### SecretFile <a name="SecretFile" id="shady-island.configuration.SecretFile"></a>

A secret file that can be saved to an EC2 instance.

Create one with a static method for its source: `secretsManager` or
`parameterStore`.

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.SecretFile.grantRead">grantRead</a></code> | Grants read access to the source of the file. |
| <code><a href="#shady-island.configuration.SecretFile.render">render</a></code> | Gets the shell commands to retrieve the secret and output the file. |

---

##### `grantRead` <a name="grantRead" id="shady-island.configuration.SecretFile.grantRead"></a>

```typescript
public grantRead(grantee: IGrantable): Grant
```

Grants read access to the source of the file.

###### `grantee`<sup>Required</sup> <a name="grantee" id="shady-island.configuration.SecretFile.grantRead.parameter.grantee"></a>

- *Type:* aws-cdk-lib.aws_iam.IGrantable

The principal to grant access to.

---

##### `render` <a name="render" id="shady-island.configuration.SecretFile.render"></a>

```typescript
public render(destination: string): string[]
```

Gets the shell commands to retrieve the secret and output the file.

###### `destination`<sup>Required</sup> <a name="destination" id="shady-island.configuration.SecretFile.render.parameter.destination"></a>

- *Type:* string

---

#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.SecretFile.parameterStore">parameterStore</a></code> | Download a file from AWS Systems Manager Parameter Store. |
| <code><a href="#shady-island.configuration.SecretFile.secretsManager">secretsManager</a></code> | Download a file from AWS Secrets Manager. |

---

##### `parameterStore` <a name="parameterStore" id="shady-island.configuration.SecretFile.parameterStore"></a>

```typescript
import { configuration } from 'shady-island'

configuration.SecretFile.parameterStore(parameter: IStringParameter, options?: FileSystemOptions)
```

Download a file from AWS Systems Manager Parameter Store.

Works with `String` and `SecureString` parameters; `SecureString` values
are decrypted. The `chown`, `chgrp`, and `chmod` options default to
`root`, `root`, and `400`.

If a `SecureString` parameter uses a customer managed KMS key, import it
with `StringParameter.fromSecureStringParameterAttributes` and pass the
`encryptionKey`, so that the instance is granted decrypt access too.

###### `parameter`<sup>Required</sup> <a name="parameter" id="shady-island.configuration.SecretFile.parameterStore.parameter.parameter"></a>

- *Type:* aws-cdk-lib.aws_ssm.IStringParameter

The parameter to download.

---

###### `options`<sup>Optional</sup> <a name="options" id="shady-island.configuration.SecretFile.parameterStore.parameter.options"></a>

- *Type:* <a href="#shady-island.configuration.FileSystemOptions">FileSystemOptions</a>

Optional filesystem options.

---

##### `secretsManager` <a name="secretsManager" id="shady-island.configuration.SecretFile.secretsManager"></a>

```typescript
import { configuration } from 'shady-island'

configuration.SecretFile.secretsManager(secret: ISecret, options?: FileSystemOptions)
```

Download a file from AWS Secrets Manager.

Only secrets stored as a `SecretString` are supported. The `chown`,
`chgrp`, and `chmod` options default to `root`, `root`, and `400`.

###### `secret`<sup>Required</sup> <a name="secret" id="shady-island.configuration.SecretFile.secretsManager.parameter.secret"></a>

- *Type:* aws-cdk-lib.aws_secretsmanager.ISecret

The secret to download.

---

###### `options`<sup>Optional</sup> <a name="options" id="shady-island.configuration.SecretFile.secretsManager.parameter.options"></a>

- *Type:* <a href="#shady-island.configuration.FileSystemOptions">FileSystemOptions</a>

Optional filesystem options.

---



### SecretFilesAddOn <a name="SecretFilesAddOn" id="shady-island.configuration.SecretFilesAddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

An add-on that writes secrets to files on the instance.

Each file comes from AWS Secrets Manager or SSM Parameter Store; see
`SecretFile`.

Files under `/run` are lost on reboot because it is a tmpfs, and User Data
runs only on first boot. This add-on instead installs a fetch script and a
systemd oneshot unit that runs it on every boot, then starts the unit
immediately, so that User Data scripts with a higher priority can read the
files.

Each secret is written atomically with its own owner, group, and mode. A
file is replaced only if its contents changed.

Units listed in `requiredBy` start after the secrets are fetched, and fail
to start if the fetch fails. On first boot, any of them already running are
restarted. When `lifetime` is set, a systemd timer fetches the secrets again
periodically; a failed refresh leaves the previous files in place.

This add-on also grants read access to each secret or parameter.

#### Initializers <a name="Initializers" id="shady-island.configuration.SecretFilesAddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.SecretFilesAddOn(files: {[ key: string ]: SecretFile}, props?: SecretFilesAddOnProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.SecretFilesAddOn.Initializer.parameter.files">files</a></code> | <code>{[ key: string ]: <a href="#shady-island.configuration.SecretFile">SecretFile</a>}</code> | - An object whose keys are file paths relative to `directory`, which may include subdirectories, and whose values describe each secret. |
| <code><a href="#shady-island.configuration.SecretFilesAddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.SecretFilesAddOnProps">SecretFilesAddOnProps</a></code> | - Optional configuration properties. |

---

##### `files`<sup>Required</sup> <a name="files" id="shady-island.configuration.SecretFilesAddOn.Initializer.parameter.files"></a>

- *Type:* {[ key: string ]: <a href="#shady-island.configuration.SecretFile">SecretFile</a>}

An object whose keys are file paths relative to `directory`, which may include subdirectories, and whose values describe each secret.

---

##### `props`<sup>Optional</sup> <a name="props" id="shady-island.configuration.SecretFilesAddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.SecretFilesAddOnProps">SecretFilesAddOnProps</a>

Optional configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.SecretFilesAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.SecretFilesAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.SecretFilesAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




### ShellCommands <a name="ShellCommands" id="shady-island.configuration.ShellCommands"></a>

A utility class that provides POSIX shell commands for User Data scripts.

#### Initializers <a name="Initializers" id="shady-island.configuration.ShellCommands.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.ShellCommands()
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |

---


#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.ShellCommands.addDirectory">addDirectory</a></code> | Uses either `mkdir` or `install` to create a directory. |
| <code><a href="#shady-island.configuration.ShellCommands.changeOwnership">changeOwnership</a></code> | Gets a command to change the ownership and/or group membership of a file. |
| <code><a href="#shady-island.configuration.ShellCommands.disableUnattendedUpgrades">disableUnattendedUpgrades</a></code> | Gets a command to disable unattended package upgrades on Debian/Ubuntu. |
| <code><a href="#shady-island.configuration.ShellCommands.downloadParameter">downloadParameter</a></code> | Gets the command to download an SSM Parameter Store parameter to a file. |
| <code><a href="#shady-island.configuration.ShellCommands.downloadSecret">downloadSecret</a></code> | Gets the command to download a Secrets Manager secret to the filesystem. |
| <code><a href="#shady-island.configuration.ShellCommands.hasUnsafeCharacters">hasUnsafeCharacters</a></code> | Checks whether text is unsafe to place inside a double-quoted shell string. |
| <code><a href="#shady-island.configuration.ShellCommands.installAptPackages">installAptPackages</a></code> | Gets commands to setup APT and install packages. |
| <code><a href="#shady-island.configuration.ShellCommands.mountElasticFileSystem">mountElasticFileSystem</a></code> | Gets the command to mount an EFS filesystem to a destination path. |
| <code><a href="#shady-island.configuration.ShellCommands.mountVolume">mountVolume</a></code> | Gets commands that mount a device by UUID and keep it mounted on reboot. |
| <code><a href="#shady-island.configuration.ShellCommands.outputFile">outputFile</a></code> | Writes the literal contents of a string to a destination file. |
| <code><a href="#shady-island.configuration.ShellCommands.quote">quote</a></code> | Quotes text so a POSIX shell passes it as exactly one argument. |
| <code><a href="#shady-island.configuration.ShellCommands.subshell">subshell</a></code> | Wraps commands in a POSIX subshell. |
| <code><a href="#shady-island.configuration.ShellCommands.syncFromBucket">syncFromBucket</a></code> | Gets commands to synchronize objects from an S3 bucket to the filesystem. |

---

##### `addDirectory` <a name="addDirectory" id="shady-island.configuration.ShellCommands.addDirectory"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.addDirectory(name: string, options?: AddDirectoryOptions)
```

Uses either `mkdir` or `install` to create a directory.

###### `name`<sup>Required</sup> <a name="name" id="shady-island.configuration.ShellCommands.addDirectory.parameter.name"></a>

- *Type:* string

The name of the directory to create.

---

###### `options`<sup>Optional</sup> <a name="options" id="shady-island.configuration.ShellCommands.addDirectory.parameter.options"></a>

- *Type:* <a href="#shady-island.configuration.AddDirectoryOptions">AddDirectoryOptions</a>

Configuration options.

---

##### `changeOwnership` <a name="changeOwnership" id="shady-island.configuration.ShellCommands.changeOwnership"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.changeOwnership(filename: string, uid?: string, gid?: string)
```

Gets a command to change the ownership and/or group membership of a file.

If both `uid` and `gid` are provided, this method returns a single
`chown` command to set both values. If just `uid` is provided, this method
returns a single `chown` command that sets the owner. If just `gid` is
provided, this method returns a single `chgrp` command. If neither are
provided, this method returns an empty array.

The owner and group are quoted, so each is passed literally. The filename
is double-quoted, so it can be a shell expression such as `$tmp`.

###### `filename`<sup>Required</sup> <a name="filename" id="shady-island.configuration.ShellCommands.changeOwnership.parameter.filename"></a>

- *Type:* string

The local filesystem path to the file or directory.

---

###### `uid`<sup>Optional</sup> <a name="uid" id="shady-island.configuration.ShellCommands.changeOwnership.parameter.uid"></a>

- *Type:* string

Optional.

The owner username or uid.

---

###### `gid`<sup>Optional</sup> <a name="gid" id="shady-island.configuration.ShellCommands.changeOwnership.parameter.gid"></a>

- *Type:* string

Optional.

The group name or gid.

---

##### `disableUnattendedUpgrades` <a name="disableUnattendedUpgrades" id="shady-island.configuration.ShellCommands.disableUnattendedUpgrades"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.disableUnattendedUpgrades()
```

Gets a command to disable unattended package upgrades on Debian/Ubuntu.

##### `downloadParameter` <a name="downloadParameter" id="shady-island.configuration.ShellCommands.downloadParameter"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.downloadParameter(parameter: IStringParameter, destination: string)
```

Gets the command to download an SSM Parameter Store parameter to a file.

Works with `String` and `SecureString` parameters; `SecureString` values
are decrypted. The parameter is fetched by ARN, so parameters shared from
another account work too. Be sure to grant your autoscaling group or EC2
instance read access.

###### `parameter`<sup>Required</sup> <a name="parameter" id="shady-island.configuration.ShellCommands.downloadParameter.parameter.parameter"></a>

- *Type:* aws-cdk-lib.aws_ssm.IStringParameter

The parameter to download.

---

###### `destination`<sup>Required</sup> <a name="destination" id="shady-island.configuration.ShellCommands.downloadParameter.parameter.destination"></a>

- *Type:* string

The local filesystem path where the value is stored.

---

##### `downloadSecret` <a name="downloadSecret" id="shady-island.configuration.ShellCommands.downloadSecret"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.downloadSecret(secret: ISecret, destination: string)
```

Gets the command to download a Secrets Manager secret to the filesystem.

Be sure to grant your autoscaling group or EC2 instance read access.

###### `secret`<sup>Required</sup> <a name="secret" id="shady-island.configuration.ShellCommands.downloadSecret.parameter.secret"></a>

- *Type:* aws-cdk-lib.aws_secretsmanager.ISecret

The secret to download.

---

###### `destination`<sup>Required</sup> <a name="destination" id="shady-island.configuration.ShellCommands.downloadSecret.parameter.destination"></a>

- *Type:* string

The local filesystem path where the secret is stored.

---

##### `hasUnsafeCharacters` <a name="hasUnsafeCharacters" id="shady-island.configuration.ShellCommands.hasUnsafeCharacters"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.hasUnsafeCharacters(text: string)
```

Checks whether text is unsafe to place inside a double-quoted shell string.

Inside double quotes, `"` ends the string, `$` and `` ` `` start
expansions, `\` escapes the next character, and a newline ends the
command. Text without these characters is passed through literally.

###### `text`<sup>Required</sup> <a name="text" id="shady-island.configuration.ShellCommands.hasUnsafeCharacters.parameter.text"></a>

- *Type:* string

The text to check, such as a file path.

---

##### `installAptPackages` <a name="installAptPackages" id="shady-island.configuration.ShellCommands.installAptPackages"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.installAptPackages(packages: string[], options?: InstallAptPackagesOptions)
```

Gets commands to setup APT and install packages.

Repositories are added with `add-apt-repository -n`, which skips the
update it would otherwise run for each one; the single `update` that
follows refreshes the package lists. `-n` needs Ubuntu 18.04 or later.

On first boot, `apt-daily.service` (which refreshes the package lists) and
`apt-daily-upgrade.service` (which runs `unattended-upgrade`) can hold
apt's locks while User Data runs. The `install` and `autoremove`
commands wait up to five minutes for the dpkg lock instead of failing at
once; the wait needs apt 1.9.11 or later (Ubuntu 20.04 and newer), and
older versions ignore the option. The `update` command takes a different
lock, on `/var/lib/apt/lists`, and apt can't wait for it, so `update` still
fails at once if another process is refreshing the package lists.

###### `packages`<sup>Required</sup> <a name="packages" id="shady-island.configuration.ShellCommands.installAptPackages.parameter.packages"></a>

- *Type:* string[]

The packages to install.

---

###### `options`<sup>Optional</sup> <a name="options" id="shady-island.configuration.ShellCommands.installAptPackages.parameter.options"></a>

- *Type:* <a href="#shady-island.configuration.InstallAptPackagesOptions">InstallAptPackagesOptions</a>

Configuration options.

---

##### `mountElasticFileSystem` <a name="mountElasticFileSystem" id="shady-island.configuration.ShellCommands.mountElasticFileSystem"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.mountElasticFileSystem(filesystem: IFileSystem, destination: string)
```

Gets the command to mount an EFS filesystem to a destination path.

Be sure to grant your autoscaling group or EC2 instance network access.

###### `filesystem`<sup>Required</sup> <a name="filesystem" id="shady-island.configuration.ShellCommands.mountElasticFileSystem.parameter.filesystem"></a>

- *Type:* aws-cdk-lib.aws_efs.IFileSystem

The EFS filesystem.

---

###### `destination`<sup>Required</sup> <a name="destination" id="shady-island.configuration.ShellCommands.mountElasticFileSystem.parameter.destination"></a>

- *Type:* string

The local filesystem path for the mount point.

---

##### `mountVolume` <a name="mountVolume" id="shady-island.configuration.ShellCommands.mountVolume"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.mountVolume(device: string, mountPoint: string, type: FileSystemType, mountOptions: string[])
```

Gets commands that mount a device by UUID and keep it mounted on reboot.

The commands add an `fstab` entry for the device's UUID unless one
exists, reload systemd so it generates the mount unit, create the mount
point, and mount it.

The commands use only POSIX shell syntax and leave the caller's shell
variables unchanged. If the device has no filesystem UUID, they log an
error and write no `fstab` entry, so the final `mount` fails. To check the result,
run `mountpoint -q` on the mount point afterward.

###### `device`<sup>Required</sup> <a name="device" id="shady-island.configuration.ShellCommands.mountVolume.parameter.device"></a>

- *Type:* string

The device path, or a shell expression such as `$device`.

---

###### `mountPoint`<sup>Required</sup> <a name="mountPoint" id="shady-island.configuration.ShellCommands.mountVolume.parameter.mountPoint"></a>

- *Type:* string

The absolute path to mount the device at, with no whitespace, which `fstab` would treat as a field separator.

---

###### `type`<sup>Required</sup> <a name="type" id="shady-island.configuration.ShellCommands.mountVolume.parameter.type"></a>

- *Type:* <a href="#shady-island.configuration.FileSystemType">FileSystemType</a>

The filesystem type on the device.

---

###### `mountOptions`<sup>Required</sup> <a name="mountOptions" id="shady-island.configuration.ShellCommands.mountVolume.parameter.mountOptions"></a>

- *Type:* string[]

The mount options, joined with commas in `fstab`.

---

##### `outputFile` <a name="outputFile" id="shady-island.configuration.ShellCommands.outputFile"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.outputFile(contents: string, destination: string, options?: OutputFileOptions)
```

Writes the literal contents of a string to a destination file.

###### `contents`<sup>Required</sup> <a name="contents" id="shady-island.configuration.ShellCommands.outputFile.parameter.contents"></a>

- *Type:* string

The file contents.

---

###### `destination`<sup>Required</sup> <a name="destination" id="shady-island.configuration.ShellCommands.outputFile.parameter.destination"></a>

- *Type:* string

The filename to output.

---

###### `options`<sup>Optional</sup> <a name="options" id="shady-island.configuration.ShellCommands.outputFile.parameter.options"></a>

- *Type:* <a href="#shady-island.configuration.OutputFileOptions">OutputFileOptions</a>

Configuration options.

---

##### `quote` <a name="quote" id="shady-island.configuration.ShellCommands.quote"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.quote(text: string)
```

Quotes text so a POSIX shell passes it as exactly one argument.

The text is wrapped in single quotes, inside which the shell interprets
nothing: no expansions, escapes, or word splitting. Each `'` in the text
is written as `'\''`, which ends the quoted string, adds an escaped quote,
and starts a new quoted string.

###### `text`<sup>Required</sup> <a name="text" id="shady-island.configuration.ShellCommands.quote.parameter.text"></a>

- *Type:* string

The text to quote, such as a file path or an argument.

---

##### `subshell` <a name="subshell" id="shady-island.configuration.ShellCommands.subshell"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.subshell(commands: string[], suffix?: string)
```

Wraps commands in a POSIX subshell.

The result is an opening `(`, each command indented by two spaces, and a
closing `)`. Variables set and `exit` called inside the subshell don't
affect the rest of the script. With no commands, the result is empty,
because `( )` is a syntax error; the suffix is dropped too.

Don't pass commands that contain a heredoc, such as those from
`outputFile`. The indentation would be added to the file's contents, and
the indented delimiter would never end the heredoc.

###### `commands`<sup>Required</sup> <a name="commands" id="shady-island.configuration.ShellCommands.subshell.parameter.commands"></a>

- *Type:* string[]

The commands to run in the subshell.

---

###### `suffix`<sup>Optional</sup> <a name="suffix" id="shady-island.configuration.ShellCommands.subshell.parameter.suffix"></a>

- *Type:* string

Shell code appended after the closing `)`, separated by a space, such as `|| echo "failed" >&2` to act on the subshell's exit status.

---

##### `syncFromBucket` <a name="syncFromBucket" id="shady-island.configuration.ShellCommands.syncFromBucket"></a>

```typescript
import { configuration } from 'shady-island'

configuration.ShellCommands.syncFromBucket(bucket: IBucket, destinations: {[ key: string ]: string})
```

Gets commands to synchronize objects from an S3 bucket to the filesystem.

e.g. `syncFromBucket(bucket, {"nginx-config": "/etc/nginx"})`.

Be sure to grant your autoscaling group or EC2 instance read access.

###### `bucket`<sup>Required</sup> <a name="bucket" id="shady-island.configuration.ShellCommands.syncFromBucket.parameter.bucket"></a>

- *Type:* aws-cdk-lib.aws_s3.IBucket

The source bucket.

---

###### `destinations`<sup>Required</sup> <a name="destinations" id="shady-island.configuration.ShellCommands.syncFromBucket.parameter.destinations"></a>

- *Type:* {[ key: string ]: string}

Record with S3 object keys to filesystem path values.

---



### Starter <a name="Starter" id="shady-island.configuration.Starter"></a>

- *Implements:* aws-cdk-lib.aws_ec2.IConnectable, aws-cdk-lib.aws_iam.IGrantable

Orchestrates the startup process of EC2 instances.

A `Starter` is a registry for add-ons. Each add-on can add permissions to the
role, network rules to the security group, or scripts to the user data.

Scripts are prioritized, so add-ons can be registered out of order but their
scripts will appear in the user data in order of priority.

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.Starter.addScript">addScript</a></code> | Add one or more commands to the user data at a specific priority. |
| <code><a href="#shady-island.configuration.Starter.withAddOns">withAddOns</a></code> | Register add-ons with this Starter. |

---

##### `addScript` <a name="addScript" id="shady-island.configuration.Starter.addScript"></a>

```typescript
public addScript(priority: number, commands: ...string[]): Starter
```

Add one or more commands to the user data at a specific priority.

###### `priority`<sup>Required</sup> <a name="priority" id="shady-island.configuration.Starter.addScript.parameter.priority"></a>

- *Type:* number

The priority of these lines (lower executes earlier).

---

###### `commands`<sup>Required</sup> <a name="commands" id="shady-island.configuration.Starter.addScript.parameter.commands"></a>

- *Type:* ...string[]

The lines to add.

---

##### `withAddOns` <a name="withAddOns" id="shady-island.configuration.Starter.withAddOns"></a>

```typescript
public withAddOns(addons: ...IStarterAddOn[]): Starter
```

Register add-ons with this Starter.

###### `addons`<sup>Required</sup> <a name="addons" id="shady-island.configuration.Starter.withAddOns.parameter.addons"></a>

- *Type:* ...<a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>[]

The add-ons to register.

---

#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.Starter.forAutoScalingGroup">forAutoScalingGroup</a></code> | Create a Starter for an auto-scaling group. |
| <code><a href="#shady-island.configuration.Starter.forInstance">forInstance</a></code> | Create a Starter for a single EC2 instance. |
| <code><a href="#shady-island.configuration.Starter.forLaunchTemplate">forLaunchTemplate</a></code> | Create a Starter for a Launch Template. |

---

##### `forAutoScalingGroup` <a name="forAutoScalingGroup" id="shady-island.configuration.Starter.forAutoScalingGroup"></a>

```typescript
import { configuration } from 'shady-island'

configuration.Starter.forAutoScalingGroup(group: AutoScalingGroup)
```

Create a Starter for an auto-scaling group.

###### `group`<sup>Required</sup> <a name="group" id="shady-island.configuration.Starter.forAutoScalingGroup.parameter.group"></a>

- *Type:* aws-cdk-lib.aws_autoscaling.AutoScalingGroup

The auto-scaling group.

---

##### `forInstance` <a name="forInstance" id="shady-island.configuration.Starter.forInstance"></a>

```typescript
import { configuration } from 'shady-island'

configuration.Starter.forInstance(instance: Instance)
```

Create a Starter for a single EC2 instance.

###### `instance`<sup>Required</sup> <a name="instance" id="shady-island.configuration.Starter.forInstance.parameter.instance"></a>

- *Type:* aws-cdk-lib.aws_ec2.Instance

The instance.

---

##### `forLaunchTemplate` <a name="forLaunchTemplate" id="shady-island.configuration.Starter.forLaunchTemplate"></a>

```typescript
import { configuration } from 'shady-island'

configuration.Starter.forLaunchTemplate(template: LaunchTemplate)
```

Create a Starter for a Launch Template.

The launch template _must_ have a defined user data property, or this
method will throw an error.

###### `template`<sup>Required</sup> <a name="template" id="shady-island.configuration.Starter.forLaunchTemplate.parameter.template"></a>

- *Type:* aws-cdk-lib.aws_ec2.LaunchTemplate

The launch template.

---

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.Starter.property.connections">connections</a></code> | <code>aws-cdk-lib.aws_ec2.Connections</code> | The network connections associated with this resource. |
| <code><a href="#shady-island.configuration.Starter.property.grantPrincipal">grantPrincipal</a></code> | <code>aws-cdk-lib.aws_iam.IPrincipal</code> | The principal to grant permissions to. |
| <code><a href="#shady-island.configuration.Starter.property.orderedLines">orderedLines</a></code> | <code>string[]</code> | All lines of the startup script in priority order. |

---

##### `connections`<sup>Required</sup> <a name="connections" id="shady-island.configuration.Starter.property.connections"></a>

```typescript
public readonly connections: Connections;
```

- *Type:* aws-cdk-lib.aws_ec2.Connections

The network connections associated with this resource.

---

##### `grantPrincipal`<sup>Required</sup> <a name="grantPrincipal" id="shady-island.configuration.Starter.property.grantPrincipal"></a>

```typescript
public readonly grantPrincipal: IPrincipal;
```

- *Type:* aws-cdk-lib.aws_iam.IPrincipal

The principal to grant permissions to.

---

##### `orderedLines`<sup>Required</sup> <a name="orderedLines" id="shady-island.configuration.Starter.property.orderedLines"></a>

```typescript
public readonly orderedLines: string[];
```

- *Type:* string[]

All lines of the startup script in priority order.

---


### Unit <a name="Unit" id="shady-island.configuration.Unit"></a>

A builder for the contents of a systemd unit file.

Each category becomes a section such as `[Unit]` or `[Service]`, rendered
in the order added. Settings that take several values, such as `Before=`,
`RequiredBy=`, or `Environment=`, accept a space-separated list in a single
entry.

> [https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html)

#### Initializers <a name="Initializers" id="shady-island.configuration.Unit.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.Unit()
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.Unit.addCategory">addCategory</a></code> | Adds a category of settings to the unit file. |
| <code><a href="#shady-island.configuration.Unit.render">render</a></code> | Renders the unit file contents. |

---

##### `addCategory` <a name="addCategory" id="shady-island.configuration.Unit.addCategory"></a>

```typescript
public addCategory(name: string, settings: {[ key: string ]: string}): Unit
```

Adds a category of settings to the unit file.

The settings are copied, so later changes to `settings` have no effect.

###### `name`<sup>Required</sup> <a name="name" id="shady-island.configuration.Unit.addCategory.parameter.name"></a>

- *Type:* string

The category name without brackets, e.g. `Service`.

---

###### `settings`<sup>Required</sup> <a name="settings" id="shady-island.configuration.Unit.addCategory.parameter.settings"></a>

- *Type:* {[ key: string ]: string}

The settings in the category, by key.

---

##### `render` <a name="render" id="shady-island.configuration.Unit.render"></a>

```typescript
public render(): string
```

Renders the unit file contents.

Categories are separated by an empty line.




### UpdateRoute53AddOn <a name="UpdateRoute53AddOn" id="shady-island.configuration.UpdateRoute53AddOn"></a>

- *Implements:* <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

An add-on that updates Route 53 with instance public-facing IP addresses.

This add-on also configures the necessary IAM policy.

#### Initializers <a name="Initializers" id="shady-island.configuration.UpdateRoute53AddOn.Initializer"></a>

```typescript
import { configuration } from 'shady-island'

new configuration.UpdateRoute53AddOn(zone: IHostedZone, subdomain: string, props?: UpdateRoute53AddOnProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOn.Initializer.parameter.zone">zone</a></code> | <code>aws-cdk-lib.aws_route53.IHostedZone</code> | - The Route 53 hosted zone. |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOn.Initializer.parameter.subdomain">subdomain</a></code> | <code>string</code> | - The subdomain of the DNS record. |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOn.Initializer.parameter.props">props</a></code> | <code><a href="#shady-island.configuration.UpdateRoute53AddOnProps">UpdateRoute53AddOnProps</a></code> | - Optional configuration properties. |

---

##### `zone`<sup>Required</sup> <a name="zone" id="shady-island.configuration.UpdateRoute53AddOn.Initializer.parameter.zone"></a>

- *Type:* aws-cdk-lib.aws_route53.IHostedZone

The Route 53 hosted zone.

---

##### `subdomain`<sup>Required</sup> <a name="subdomain" id="shady-island.configuration.UpdateRoute53AddOn.Initializer.parameter.subdomain"></a>

- *Type:* string

The subdomain of the DNS record.

---

##### `props`<sup>Optional</sup> <a name="props" id="shady-island.configuration.UpdateRoute53AddOn.Initializer.parameter.props"></a>

- *Type:* <a href="#shady-island.configuration.UpdateRoute53AddOnProps">UpdateRoute53AddOnProps</a>

Optional configuration properties.

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.UpdateRoute53AddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.UpdateRoute53AddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.UpdateRoute53AddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

---




## Protocols <a name="Protocols" id="Protocols"></a>

### ICertbotAuthenticator <a name="ICertbotAuthenticator" id="shady-island.configuration.ICertbotAuthenticator"></a>

- *Implemented By:* <a href="#shady-island.configuration.CertbotAuthenticator">CertbotAuthenticator</a>, <a href="#shady-island.configuration.ICertbotAuthenticator">ICertbotAuthenticator</a>

Proves control of a certificate's domains to the ACME server.

Certbot implements ACME challenges with authenticator plugins, such as
`webroot` for `http-01` and `dns-route53` for `dns-01`. Implement this
interface to use a plugin the built-in authenticators don't cover.

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.ICertbotAuthenticator.bind">bind</a></code> | Prepares the authenticator for an add-on's certificate. |

---

##### `bind` <a name="bind" id="shady-island.configuration.ICertbotAuthenticator.bind"></a>

```typescript
public bind(starter: Starter, domains: string[]): CertbotAuthenticatorConfig
```

Prepares the authenticator for an add-on's certificate.

Called once per certificate from the add-on's `configure`. Adds any IAM grants or
security group rules to the starter, and validates the domains.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.ICertbotAuthenticator.bind.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

The starter being configured.

---

###### `domains`<sup>Required</sup> <a name="domains" id="shady-island.configuration.ICertbotAuthenticator.bind.parameter.domains"></a>

- *Type:* string[]

The certificate's domains, in order.

---


### IFirewallRules <a name="IFirewallRules" id="shady-island.configuration.IFirewallRules"></a>

- *Implemented By:* <a href="#shady-island.configuration.IFirewallRules">IFirewallRules</a>

Used to configure on-instance firewall rules (e.g. iptables, firewalld).

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.IFirewallRules.buildCommands">buildCommands</a></code> | Retrieves the shell commands used to configure the instance firewall. |
| <code><a href="#shady-island.configuration.IFirewallRules.inbound">inbound</a></code> | Declare an inbound rule. |
| <code><a href="#shady-island.configuration.IFirewallRules.inboundFromAnyIpv4">inboundFromAnyIpv4</a></code> | Declare an inbound rule that covers all IPv4 addresses. |
| <code><a href="#shady-island.configuration.IFirewallRules.inboundFromAnyIpv6">inboundFromAnyIpv6</a></code> | Declare an inbound rule that covers all IPv6 addresses. |
| <code><a href="#shady-island.configuration.IFirewallRules.outbound">outbound</a></code> | Declare an outbound rule. |
| <code><a href="#shady-island.configuration.IFirewallRules.outboundToAnyIpv4">outboundToAnyIpv4</a></code> | Declare an outbound rule that covers all IPv4 addresses. |
| <code><a href="#shady-island.configuration.IFirewallRules.outboundToAnyIpv6">outboundToAnyIpv6</a></code> | Declare an outbound rule that covers all IPv6 addresses. |

---

##### `buildCommands` <a name="buildCommands" id="shady-island.configuration.IFirewallRules.buildCommands"></a>

```typescript
public buildCommands(): string[]
```

Retrieves the shell commands used to configure the instance firewall.

##### `inbound` <a name="inbound" id="shady-island.configuration.IFirewallRules.inbound"></a>

```typescript
public inbound(port: Port, address: Address): IFirewallRules
```

Declare an inbound rule.

Only the following protocols are allowed: TCP, UDP, ICMP, and ICMPv6. The
address can be a single address or a range of addresses in CIDR notation.

###### `port`<sup>Required</sup> <a name="port" id="shady-island.configuration.IFirewallRules.inbound.parameter.port"></a>

- *Type:* aws-cdk-lib.aws_ec2.Port

The ingress port.

---

###### `address`<sup>Required</sup> <a name="address" id="shady-island.configuration.IFirewallRules.inbound.parameter.address"></a>

- *Type:* shady-island.networking.Address

The source address.

---

##### `inboundFromAnyIpv4` <a name="inboundFromAnyIpv4" id="shady-island.configuration.IFirewallRules.inboundFromAnyIpv4"></a>

```typescript
public inboundFromAnyIpv4(port: Port): IFirewallRules
```

Declare an inbound rule that covers all IPv4 addresses.

Only the following protocols are allowed: TCP, UDP, ICMP, and ICMPv6.

###### `port`<sup>Required</sup> <a name="port" id="shady-island.configuration.IFirewallRules.inboundFromAnyIpv4.parameter.port"></a>

- *Type:* aws-cdk-lib.aws_ec2.Port

The ingress port.

---

##### `inboundFromAnyIpv6` <a name="inboundFromAnyIpv6" id="shady-island.configuration.IFirewallRules.inboundFromAnyIpv6"></a>

```typescript
public inboundFromAnyIpv6(port: Port): IFirewallRules
```

Declare an inbound rule that covers all IPv6 addresses.

Only the following protocols are allowed: TCP, UDP, ICMP, and ICMPv6.

###### `port`<sup>Required</sup> <a name="port" id="shady-island.configuration.IFirewallRules.inboundFromAnyIpv6.parameter.port"></a>

- *Type:* aws-cdk-lib.aws_ec2.Port

The ingress port.

---

##### `outbound` <a name="outbound" id="shady-island.configuration.IFirewallRules.outbound"></a>

```typescript
public outbound(port: Port, address: Address): IFirewallRules
```

Declare an outbound rule.

Only the following protocols are allowed: TCP, UDP, ICMP, and ICMPv6. The
address can be a single address or a range of addresses in CIDR notation.

###### `port`<sup>Required</sup> <a name="port" id="shady-island.configuration.IFirewallRules.outbound.parameter.port"></a>

- *Type:* aws-cdk-lib.aws_ec2.Port

The egress port.

---

###### `address`<sup>Required</sup> <a name="address" id="shady-island.configuration.IFirewallRules.outbound.parameter.address"></a>

- *Type:* shady-island.networking.Address

The target address.

---

##### `outboundToAnyIpv4` <a name="outboundToAnyIpv4" id="shady-island.configuration.IFirewallRules.outboundToAnyIpv4"></a>

```typescript
public outboundToAnyIpv4(port: Port): IFirewallRules
```

Declare an outbound rule that covers all IPv4 addresses.

Only the following protocols are allowed: TCP, UDP, and ICMP.

###### `port`<sup>Required</sup> <a name="port" id="shady-island.configuration.IFirewallRules.outboundToAnyIpv4.parameter.port"></a>

- *Type:* aws-cdk-lib.aws_ec2.Port

The egress port.

---

##### `outboundToAnyIpv6` <a name="outboundToAnyIpv6" id="shady-island.configuration.IFirewallRules.outboundToAnyIpv6"></a>

```typescript
public outboundToAnyIpv6(port: Port): IFirewallRules
```

Declare an outbound rule that covers all IPv6 addresses.

Only the following protocols are allowed: TCP, UDP, and ICMPv6.

###### `port`<sup>Required</sup> <a name="port" id="shady-island.configuration.IFirewallRules.outboundToAnyIpv6.parameter.port"></a>

- *Type:* aws-cdk-lib.aws_ec2.Port

The egress port.

---


### IStarterAddOn <a name="IStarterAddOn" id="shady-island.configuration.IStarterAddOn"></a>

- *Implemented By:* <a href="#shady-island.configuration.BucketSyncAddOn">BucketSyncAddOn</a>, <a href="#shady-island.configuration.CertbotAddOn">CertbotAddOn</a>, <a href="#shady-island.configuration.ElasticBlockStoreAddOn">ElasticBlockStoreAddOn</a>, <a href="#shady-island.configuration.ElasticFileSystemAddOn">ElasticFileSystemAddOn</a>, <a href="#shady-island.configuration.InstanceFirewallAddOn">InstanceFirewallAddOn</a>, <a href="#shady-island.configuration.SecretFilesAddOn">SecretFilesAddOn</a>, <a href="#shady-island.configuration.UpdateRoute53AddOn">UpdateRoute53AddOn</a>, <a href="#shady-island.configuration.IStarterAddOn">IStarterAddOn</a>

A component involved in the startup process of an EC2 instance.

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#shady-island.configuration.IStarterAddOn.configure">configure</a></code> | Any configuration or customization of the virtual machine takes place here. |

---

##### `configure` <a name="configure" id="shady-island.configuration.IStarterAddOn.configure"></a>

```typescript
public configure(starter: Starter): void
```

Any configuration or customization of the virtual machine takes place here.

###### `starter`<sup>Required</sup> <a name="starter" id="shady-island.configuration.IStarterAddOn.configure.parameter.starter"></a>

- *Type:* <a href="#shady-island.configuration.Starter">Starter</a>

The starter that can be configured.

---


