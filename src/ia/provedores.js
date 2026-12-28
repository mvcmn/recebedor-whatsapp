// Como falar com cada IA: Groq e Claude.
export const erro = async r =>
  Object.assign(
    new Error(
      r.status === 401 || r.status === 403
        ? 'chave recusada'
        : r.status === 429
          ? 'limite de uso atingido'
          : r.status === 400 && /credit|billing/i.test(await r.text().catch(() => ''))
            ? 'sem crédito'
            : `erro ${r.status}`
    ),
    { status: r.status, espera: Number(r.headers.get('retry-after')) || 0 }
  )
export const PROVEDORES = {
  Groq: {
    chave: 'GROQ_API_KEY',
    modelo: 'GROQ_MODELO',
    padrao: 'openai/gpt-oss-120b',
    base: 'https://api.groq.com',
    async pedir({ base, chave, modelo, sistema, conteudo, json, buscar }) {
      const r = await buscar(`${base}/openai/v1/chat/completions`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
        body: JSON.stringify({
          model: modelo,
          max_completion_tokens: 2500,
          ...(json && { response_format: { type: 'json_object' } }),
          messages: [
            { role: 'system', content: sistema },
            { role: 'user', content: conteudo }
          ]
        })
      })
      if (!r.ok) throw await erro(r)
      return (await r.json()).choices?.[0]?.message?.content
    }
  },
  Claude: {
    chave: 'ANTHROPIC_API_KEY',
    modelo: 'CLAUDE_MODELO',
    padrao: 'claude-haiku-5-5',
    base: 'https://api.anthropic.com',
    async pedir({ base, chave, modelo, sistema, conteudo, buscar }) {
      const r = await buscar(`${base}/v1/messages`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(25_000),
        headers: { 'Content-Type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: modelo,
          max_tokens: 2000,
          system: sistema,
          messages: [{ role: 'user', content: conteudo }]
        })
      })
      if (!r.ok) throw await erro(r)
      return (await r.json()).content
        ?.filter(b => b.type === 'text')
        .map(b => b.text)
        .join('')
    }
  }
}
