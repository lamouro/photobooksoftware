export async function readFont(file: string): Promise<Uint8Array> {
  const reply = await fetch(`/fonts/${file}`)
  if (!reply.ok) throw new Error(`${file} is not in the app`)
  return new Uint8Array(await reply.arrayBuffer())
}
