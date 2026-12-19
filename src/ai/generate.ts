// Text-to-image for disc art. The prompt is wrapped so the generator knows the art
// will be cropped to a circle, printed in a few flat filament colors, and needs bold,
// clean shapes (no gradients, no fine detail that a 0.4 mm nozzle can't lay down).

export type Provider = 'pollinations' | 'openai';

export interface GenerateOptions {
  prompt: string;
  colorNames: string[]; // filament color names, body first
  provider: Provider;
  apiKey?: string; // OpenAI key, stored only in this browser
  seed?: number;
}

export function buildArtPrompt(prompt: string, colorNames: string[]): string {
  const [body, ...art] = colorNames;
  const palette = art.length ? `using only these flat colors: ${art.join(', ')}` : 'in one flat color';
  return [
    `Circular emblem artwork for the top of a flying disc: ${prompt.trim()}.`,
    `Centered composition that fills a circle, nothing important near the edges.`,
    `Bold flat vector style, thick clean shapes, no gradients, no shading, no texture, no thin lines, no small details, no text unless asked.`,
    `${palette}, on a plain solid ${body ?? 'white'} background.`,
    'Sticker / screen-print look, high contrast.',
  ].join(' ');
}

export async function generateImage(opts: GenerateOptions): Promise<Blob> {
  const full = buildArtPrompt(opts.prompt, opts.colorNames);
  if (opts.provider === 'openai') {
    if (!opts.apiKey) throw new Error('Add an OpenAI API key in Settings to use this provider.');
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify({ model: 'gpt-image-1', prompt: full, size: '1024x1024', n: 1 }),
    });
    if (!res.ok) throw new Error(`OpenAI error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error('OpenAI returned no image.');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  }
  const seed = opts.seed ?? Math.floor(Math.random() * 1e6);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(full)}?width=1024&height=1024&nologo=true&seed=${seed}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image service error ${res.status}`);
  return await res.blob();
}
