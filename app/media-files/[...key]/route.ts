import { NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';

/**
 * Serve objects stored on disk under MEDIA_DIR at `/media-files/<key>`.
 *
 * In production nginx is configured to serve this path directly from MEDIA_DIR,
 * so this handler is the local-dev server and a fallback. Keeping it means the
 * app works the same with or without the nginx alias.
 */

export const dynamic = 'force-dynamic';

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.json': 'application/json',
};

function getRoot(): string {
  const dir = process.env.MEDIA_DIR;
  return dir && dir.trim() ? dir : path.join(process.cwd(), 'data');
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string[] }> }
) {
  const { key } = await params;
  const rel = key.map((seg) => decodeURIComponent(seg)).join('/');

  const root = path.resolve(getRoot());
  const full = path.resolve(root, rel);
  // Reject any path that escapes the data root.
  if (full !== root && !full.startsWith(root + path.sep)) {
    return new NextResponse('Not found', { status: 404 });
  }

  try {
    const data = await fs.readFile(full);
    const ext = path.extname(full).toLowerCase();
    const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream';
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}
