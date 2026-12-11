import { NextResponse } from 'next/server';
import { loadState, updateBoard } from '@/lib/store';
import { apiKeyRole } from '@/lib/auth';
import { stampAgent } from '@/lib/agents';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const role = apiKeyRole(req.headers.get('x-api-key'));
  if (!role) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const projectId = String(body?.projectId || '');
  const files = Array.isArray(body?.files) ? body.files : null;
  if (!projectId || !files) {
    return NextResponse.json({ error: 'need projectId and files[]' }, { status: 400 });
  }
  let project: any = null;
  await updateBoard((board) => {
    project = (board.projects || []).find((p: any) => p.id === projectId);
    if (!project) return;
    project.files = files.map((x: any) => ({
      id: String(x.id || ''),
      name: String(x.name || ''),
      mimeType: String(x.mimeType || x.mime_type || ''),
      url: String(x.url || x.web_view_link || ''),
      modified: String(x.modified || x.modified_time || ''),
    }));
    project.filesRefreshedAt = new Date().toISOString();
    stampAgent(board, role);
    board.updatedAt = project.filesRefreshedAt;
  });
  if (!project) return NextResponse.json({ error: 'unknown project' }, { status: 404 });
  return NextResponse.json({ ok: true, count: project.files.length, refreshedAt: project.filesRefreshedAt });
}

export async function GET(req: Request) {
  if (!apiKeyRole(req.headers.get('x-api-key'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const board = await loadState();
  if (!board) return NextResponse.json({ projects: [] });
  return NextResponse.json({
    projects: (board.projects || []).map((p: any) => ({
      id: p.id,
      name: p.name?.v ?? '',
      files: p.files || [],
      refreshedAt: p.filesRefreshedAt || null,
    })),
  });
}

