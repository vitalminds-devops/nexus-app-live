export const FILES_PORT = Symbol('FILES_PORT');
/** Private storage only: no public URLs, the API streams the bytes. */
export interface FilesPort {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<ReadableStream<Uint8Array> | null>;
  delete(key: string): Promise<void>;
}
