import type { RequestContext } from '../context'
import type { DevEmailPreviewBinding } from '../email/dev-preview'
import { escapeHtml } from '../email/messages'
import { notFound } from '../http/errors'

// Email markup relies on inline styles; keep previews script-free and isolated.
const previewPolicy =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

const previewBinding = (context: RequestContext): DevEmailPreviewBinding => {
  if (context.env.APP_ENV !== 'development') {
    throw notFound('not_found', 'No such endpoint.')
  }

  const binding = context.env.EMAIL as Partial<DevEmailPreviewBinding> | undefined
  if (
    !binding ||
    typeof binding.listEmailPreviews !== 'function' ||
    typeof binding.getEmailPreview !== 'function'
  ) {
    throw notFound('not_found', 'No such endpoint.')
  }

  return binding as DevEmailPreviewBinding
}

const renderListPage = (itemsHtml: string): string => `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>E-mails do FMail local — Amigo Secreto</title>
    <style>
      body { margin: 0; padding: 2rem 1rem; background: #faf6f0; color: #1b3b2b; font-family: system-ui, sans-serif; }
      main { max-width: 720px; margin: 0 auto; }
      h1 { font-family: Georgia, serif; margin-top: 0; }
      p { line-height: 1.5; }
      ul { list-style: none; padding: 0; display: grid; gap: 0.75rem; }
      li { background: #f3ece1; border: 1px solid rgba(27, 59, 43, 0.14); border-radius: 10px; padding: 0.9rem; }
      a { color: #a62f2a; font-weight: 700; }
      li p { margin: 0.35rem 0 0; color: #4e6457; font-size: 0.88rem; }
    </style>
  </head>
  <body>
    <main>
      <h1>E-mails do FMail local</h1>
      <p>Capturados pelo stub de desenvolvimento (<code>dev/fmail-stub</code>). Nada é enviado.</p>
      ${itemsHtml}
    </main>
  </body>
</html>`

export const listDevEmailPreviewsHandler = async (context: RequestContext): Promise<Response> => {
  const binding = previewBinding(context)
  const previews = await binding.listEmailPreviews()
  const itemsHtml =
    previews.length === 0
      ? '<p>Nenhum e-mail capturado ainda. Crie um convite com e-mail para vê-lo aqui.</p>'
      : `<ul>${previews
          .map(
            (preview) => `<li>
        <a href="/api/dev/email-previews/${encodeURIComponent(preview.id)}">${escapeHtml(preview.subject)}</a>
        <p>Para ${escapeHtml(preview.to)} · De ${escapeHtml(preview.from)} · ${escapeHtml(preview.createdAt)}</p>
      </li>`,
          )
          .join('')}</ul>`

  return new Response(renderListPage(itemsHtml), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': previewPolicy,
    },
  })
}

export const getDevEmailPreviewHandler = async (context: RequestContext): Promise<Response> => {
  const binding = previewBinding(context)
  const previewId = context.params.previewId ?? ''
  const preview = await binding.getEmailPreview(previewId)
  if (!preview) throw notFound('preview_not_found', 'No such email preview.')

  const isHtml = preview.contentType === 'text/html'
  return new Response(preview.content, {
    headers: {
      'content-type': isHtml ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      ...(isHtml ? { 'content-security-policy': previewPolicy } : {}),
    },
  })
}
