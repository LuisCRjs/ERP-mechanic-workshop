import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3'

/** Dónde viven los archivos de las fotos; la base solo guarda su llave. */
export type PhotoStorage = {
  put: (key: string, data: Buffer, mimeType: string) => Promise<void>
  get: (key: string) => Promise<Buffer>
  remove: (key: string) => Promise<void>
}

/** Carpeta local: desarrollo y pruebas. Las llaves las genera el servidor, nunca el usuario. */
export function createDiskStorage(dir: string): PhotoStorage {
  return {
    async put(key, data) {
      const path = join(dir, key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, data)
    },
    get: (key) => readFile(join(dir, key)),
    remove: (key) => rm(join(dir, key), { force: true }),
  }
}

/** Bucket de S3. Las credenciales salen del entorno (`AWS_ACCESS_KEY_ID`…). */
export function createS3Storage(bucket: string, config: S3ClientConfig = {}): PhotoStorage {
  const s3 = new S3Client(config)
  return {
    async put(Key, Body, ContentType) {
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key, Body, ContentType }))
    },
    async get(Key) {
      const { Body } = await s3.send(new GetObjectCommand({ Bucket: bucket, Key }))
      return Buffer.from(await Body!.transformToByteArray())
    },
    async remove(Key) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key }))
    },
  }
}
