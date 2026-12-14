export const VISION_PORT = Symbol('VISION_PORT');
/** The AI photo check (A12). The result is parsed with `visionResultSchema` from the shared package (M1). */
export interface VisionPort {
  check(input: { images: Buffer[]; references: Buffer[]; prompt: string }): Promise<unknown>;
}
