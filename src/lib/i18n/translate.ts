import { Fragment, createElement, type ReactNode } from 'react'
import type en from './dictionaries/en.json'

export type Messages = typeof en

type Leaves<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>
}[keyof T & string]

export type MessageKey = Leaves<Messages>
type Vars = Record<string, string | number>
type RichTags = Record<string, (chunk: string) => ReactNode>

export interface Translator {
  (key: MessageKey, vars?: Vars): string
  /** Texte contenant des balises `<tag>…</tag>` remplacées par des éléments React (liens, gras…). */
  rich(key: MessageKey, tags: RichTags, vars?: Vars): ReactNode[]
}

export type Namespace = keyof Messages

function lookup(messages: Partial<Messages>, key: string): string {
  let node: unknown = messages
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in node) {
      node = (node as Record<string, unknown>)[part]
    } else {
      return key
    }
  }
  return typeof node === 'string' ? node : key
}

function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text
  return text.replace(/\{\{(\w+)\}\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match))
}

export function createTranslator(messages: Partial<Messages>): Translator {
  const t = ((key, vars) => interpolate(lookup(messages, key), vars)) as Translator

  t.rich = (key, tags, vars) => {
    const text = t(key, vars)
    const nodes: ReactNode[] = []
    const pattern = /<(\w+)>(.*?)<\/\1>/g
    let cursor = 0
    let match: RegExpExecArray | null
    while ((match = pattern.exec(text))) {
      if (match.index > cursor) nodes.push(text.slice(cursor, match.index))
      const render = tags[match[1]]
      nodes.push(createElement(Fragment, { key: match.index }, render ? render(match[2]) : match[2]))
      cursor = pattern.lastIndex
    }
    if (cursor < text.length) nodes.push(text.slice(cursor))
    return nodes
  }

  return t
}
