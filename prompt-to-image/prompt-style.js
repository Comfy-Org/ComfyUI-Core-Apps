import { models } from './workflows.js'

export const usesAnimaTags = (imageModel) => models[imageModel]?.family === 'anima'

export const positiveInstructions =
  'Write only what should be visible in the finished image. Treat exclusions in the brief as constraints: silently omit those subjects and describe the intended visible scene instead. Never list unwanted subjects, negative tags, or a negative prompt. Preserve explicitly requested lettering as quoted text.'

export const tagInstructions =
  'Use a Danbooru-style tag list: one line of concise English visual tags separated by a comma and a space. Use lowercase except for exact lettering. Describe the subject, action, composition, medium, palette and light with concrete tags.'

const exclusion =
  /\b(?:no(?!\.\s*\d)|not|never|without|avoid(?:ing)?|exclude[ds]?|excluding|omit(?:ted|ting)?|absence of|devoid of|free of|free from|lack(?:s|ing)?|\w+n['’]t)\b|[-‐‑]free\b/i
const quotedText = /"[^"\n]+"|“[^”\n]+”|'[^'\n]+'|‘[^’\n]+’/g

// Recover simple exclusion clauses even when a writer puts them in the positive field.
// Leave ambiguous language to the writer and preserve literal lettering through punctuation cleanup.
export function splitExclusions(value) {
  const terms = []
  const literals = []
  let text = value.replace(quotedText, (quote) => {
    literals.push(quote)
    return '\u0000' + (literals.length - 1) + '\u0000'
  })
  const directive = /\b(no|without|avoid|omit|exclude|excluding|leave out|remove|(?:do not|don't|don’t) (?:include|show|add))[_ ]+([^,.;!?:\n]+)/gi
  text = text.replace(directive, (clause, verb, list, offset) => {
    if (/\b(?:not|don't|don’t|never)\s*$/i.test(text.slice(0, offset))) return clause
    let names = list.trim().replace(/_/g, ' ').replace(/\s+(?:(?:are|is)\s+)?(?:present|visible|in sight)$/i, '')
    names = names.replace(/^(?:introducing|including|adding|showing)\s+(?:any\s+)?/i, '')
    if (/^(?:unwanted|unnecessary|additional|other) (?:elements|details|changes|content)$/i.test(names))
      return '\u0001'
    let replacement = '\u0001'
    if (verb.toLowerCase() === 'remove') {
      const location = /\s+from\s+(.+)/i.exec(names)
      if (location) {
        names = names.slice(0, location.index)
        replacement = 'fill the cleared area in ' + location[1]
      }
    }
    const subjects = names.split(/\s+(?:and|or|nor)\s+/i)
      .map((term) => term.replace(/^(?:(?:no|any|a|an|the)\s+)+/i, '').trim())
    // Leave preservation instructions and complex clauses to the writer.
    const ambiguous = /\b(?:chang(?:e[sd]?|ing)|alter(?:ations?|ing)?|modif(?:y|ying)|remov(?:e|ing)|losing|adding|moving|keep|include|show|only|more|less|but|from|with|which|that|there|are|was|is)\b/i
    if (subjects.some((term) => !term || term.includes('\u0000') || term.split(/\s+/).length > 5 || ambiguous.test(term)))
      return clause
    terms.push(...subjects)
    return replacement
  })
  // Remove the punctuation belonging to each removed clause, including consecutive exclusion tags.
  text = text.replace(/(^|[,;.!?])(?:[ \t]*\u0001[ \t]*[,;.!?])+/g, '$1')
    .replace(/[ \t]*\u0001/g, '').replace(/[,;]\s*$/g, '').trim()
  return { text: text.replace(/\u0000(\d+)\u0000/g, (_, i) => literals[i]), terms }
}

// A writer may echo preserved subjects or literal sign text in its negative field.
export function preservedDetails(brief) {
  const phrases = Array.from(brief.matchAll(/\b(?:keep|retain|preserve|maintain|do not (?:change|remove))\s+([^.;!\n]+)/gi), (m) => m[1])
  const literals = (brief.match(quotedText) ?? []).map((quote) => quote.slice(1, -1))
  return [...phrases, ...literals].map((text) => ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ')
}

// Only match explicit exclusions. A bare tag such as "red fur" remains a positive instruction.
function excludedSubjects(brief) {
  const subjects = []
  const clauses = brief.replace(quotedText, '').replace(/_/g, ' ').toLowerCase()
  const excluded =
    /\b(?:no|without|exclude|omit|avoid)\s+(?:any\s+)?([a-z]+(?:[ -][a-z]+){0,3})(?=\s*[,.;!\n]|$)/g
  for (const [, phrase] of clauses.matchAll(excluded)) {
    if (/^(?:people|humans?|persons?)$/.test(phrase)) {
      subjects.push(
        /\b(?:people|humans?|persons?|men|women|man|woman|crowd|pedestrians?|(?:lone|human|silhouetted) figures?|\d+(?:girls?|boys?))\b/i,
      )
    } else {
      // The capture contains only letters, spaces and hyphens. Allow regular singular/plural variants.
      const base = phrase.endsWith('s') && !phrase.endsWith('ss') ? phrase.slice(0, -1) : phrase
      subjects.push(new RegExp('\\b' + base + 's?\\b', 'i'))
    }
  }
  return subjects
}

export function positivePrompt(value, { tags = false, brief = '', compact = false, relaxed = false } = {}) {
  // Protect requested sign or title text, including commas, while checking the surrounding directions.
  const subjects = excludedSubjects(brief)
  const unwanted = (text) => exclusion.test(text) || subjects.some((pattern) => pattern.test(text))
  const literals = []
  if (relaxed && exclusion.test(value)) value = splitExclusions(value).text
  let text = value.replace(quotedText, (quote, offset) => {
    const words = quote.slice(1, -1)
    const requested = (brief.match(quotedText) ?? []).some((literal) => literal.slice(1, -1) === words)
    const lettering = /\b(?:reads?|says?|lettering|inscription|text)\s*[:=]?\s*$/i.test(
      value.slice(0, offset),
    )
    if (!requested && !lettering) return quote
    literals.push(quote)
    return '\u0000' + (literals.length - 1) + '\u0000'
  })
  const restore = (s) => s.replace(/\u0000(\d+)\u0000/g, (match, i) => literals[i] ?? match)
  const fail = (reason) => {
    throw Object.assign(new Error(reason), { retryRewrite: true })
  }
  text = text.split(/\bnegative(?:[ _]+(?:prompt|tags))?\s*:/i)[0].trim()
  if (!tags) {
    if (relaxed && unwanted(text)) {
      const clauses = text.match(/[^,;.!?\n]+[,;.!?]*/g) ?? []
      text = clauses.filter((clause) => !unwanted(clause)).join('').trim().replace(/[,;]$/, '')
    }
    if (relaxed && !text) return ''
    if (unwanted(text) || !text) fail('The writer returned exclusions in the positive prompt.')
    return restore(text)
  }

  const list = text.replace(/^(?:tags|positive prompt):\s*/i, '').replace(/\.$/, '')
  const fields = list
    .split(/[,\n]+/)
    .map((tag) => tag.trim())
    .filter(Boolean)
  const result = new Set()
  for (const field of fields) {
    const words = field.replace(/_/g, ' ')
    if (unwanted(words) || /^[-−]/.test(field)) continue
    if (!relaxed && (/^(?:or|nor|and)\s/i.test(words) || words.split(/\s+/).length > 8 || /[.!?]\s/.test(words)))
      fail('The writer did not return comma-separated visual tags.')
    result.add(field.toLowerCase())
  }
  if (!relaxed && result.size < (compact ? 1 : 2))
    fail('The writer did not return comma-separated tags describing visible details.')
  return restore([...result].join(', '))
}
