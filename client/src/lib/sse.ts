/** Incremental SSE decoding, including split UTF-8, CRLF and multiline data. */
export async function* readEvents(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;
  const parse = (block: string) => {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    return data.length ? { event, data: data.join('\n') } : null;
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const result = parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        if (result) yield result;
      }
      if (done) {
        finished = true;
        const result = parse(buffer);
        if (result) yield result;
        break;
      }
    }
  } finally {
    if (!finished) { try { await reader.cancel(); } catch { /* Keep the original stream error. */ } }
    reader.releaseLock();
  }
}
