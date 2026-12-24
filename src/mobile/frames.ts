/** Separa la respuesta de /camera en fotogramas: [longitud][giro][JPEG]. */
export class FrameParser {
  private rest = new Uint8Array(0);

  /** Devuelve solo el último fotograma completo: los anteriores ya llegan tarde. */
  push(chunk: Uint8Array): { turn: number; jpeg: Uint8Array<ArrayBuffer> } | null {
    const data = new Uint8Array(this.rest.length + chunk.length);
    data.set(this.rest);
    data.set(chunk, this.rest.length);
    const view = new DataView(data.buffer);
    let at = 0;
    let last = null;
    while (data.length - at >= 8) {
      const end = at + 8 + view.getUint32(at);
      if (end > data.length) break;
      last = { turn: view.getUint32(at + 4), jpeg: data.slice(at + 8, end) };
      at = end;
    }
    this.rest = data.slice(at);
    return last;
  }
}
