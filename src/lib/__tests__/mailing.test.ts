import { describe, expect, it } from 'vitest'

import {
  dedupeRecipients,
  groupIdsForEvent,
  membersToRecipients,
  resolveRecipients,
  ruleMatches,
  selectMatchingRules,
  type MailUserLookup,
} from '@/lib/mailing/resolve-recipients'
import {
  MailGroupMemberSchema,
  MailGroupSchema,
  NotifyEventSchema,
  type MailGroupMember,
  type MailRule,
} from '@/lib/mailing/types'

const rule = (overrides: Partial<MailRule> = {}): MailRule => ({
  id: 'r1',
  event: 'STAGE_COMPLETED',
  groupId: 'g-producto',
  enabled: true,
  productTypeId: null,
  ...overrides,
})

const member = (overrides: Partial<MailGroupMember> = {}): MailGroupMember => ({
  id: 'm1',
  groupId: 'g-producto',
  userId: null,
  email: null,
  name: null,
  ...overrides,
})

const users: MailUserLookup[] = [
  { id: 'u1', email: 'ana@memoob.com', name: 'Ana Pérez' },
  { id: 'u2', email: 'beto@memoob.com', name: null },
]

describe('ruleMatches', () => {
  it('matchea una regla general (sin tipo) para cualquier producto', () => {
    expect(ruleMatches(rule(), 'STAGE_COMPLETED', 'pt-portal')).toBe(true)
    expect(ruleMatches(rule(), 'STAGE_COMPLETED', null)).toBe(true)
  })

  it('no matchea si el evento es otro', () => {
    expect(ruleMatches(rule(), 'ALL_STAGES_COMPLETED', null)).toBe(false)
  })

  it('no matchea si la regla está deshabilitada', () => {
    expect(
      ruleMatches(rule({ enabled: false }), 'STAGE_COMPLETED', null),
    ).toBe(false)
  })

  it('una regla con tipo solo matchea productos de ese tipo', () => {
    const specific = rule({ productTypeId: 'pt-portal' })
    expect(ruleMatches(specific, 'STAGE_COMPLETED', 'pt-portal')).toBe(true)
    expect(ruleMatches(specific, 'STAGE_COMPLETED', 'pt-generico')).toBe(false)
  })

  it('una regla con tipo no alcanza productos sin tipo asignado', () => {
    const specific = rule({ productTypeId: 'pt-portal' })
    expect(ruleMatches(specific, 'STAGE_COMPLETED', null)).toBe(false)
  })
})

describe('selectMatchingRules / groupIdsForEvent', () => {
  const rules = [
    rule({ id: 'r1', groupId: 'g-producto' }),
    rule({ id: 'r2', groupId: 'g-it', productTypeId: 'pt-portal' }),
    rule({ id: 'r3', groupId: 'g-off', enabled: false }),
    rule({ id: 'r4', event: 'ALL_STAGES_COMPLETED', groupId: 'g-comercial' }),
  ]

  it('devuelve solo las reglas activas del evento y del tipo', () => {
    const matched = selectMatchingRules(rules, 'STAGE_COMPLETED', 'pt-portal')
    expect(matched.map((r) => r.id)).toEqual(['r1', 'r2'])
  })

  it('excluye la regla de otro tipo de producto', () => {
    const matched = selectMatchingRules(rules, 'STAGE_COMPLETED', 'pt-generico')
    expect(matched.map((r) => r.id)).toEqual(['r1'])
  })

  it('deduplica los grupos alcanzados', () => {
    const duplicated = [
      rule({ id: 'a', groupId: 'g-producto' }),
      rule({ id: 'b', groupId: 'g-producto', productTypeId: 'pt-portal' }),
    ]
    expect(groupIdsForEvent(duplicated, 'STAGE_COMPLETED', 'pt-portal')).toEqual(
      ['g-producto'],
    )
  })

  it('sin reglas activas no alcanza ningún grupo', () => {
    expect(groupIdsForEvent(rules, 'READY_FOR_PRODUCTION', null)).toEqual([])
  })
})

describe('membersToRecipients', () => {
  it('resuelve el email de un miembro que es usuario de la app', () => {
    const result = membersToRecipients([member({ userId: 'u1' })], users)
    expect(result).toEqual([{ email: 'ana@memoob.com', name: 'Ana Pérez' }])
  })

  it('usa el email como nombre si el usuario no tiene nombre cargado', () => {
    const result = membersToRecipients([member({ userId: 'u2' })], users)
    expect(result).toEqual([
      { email: 'beto@memoob.com', name: 'beto@memoob.com' },
    ])
  })

  it('descarta al miembro cuyo usuario ya no existe', () => {
    expect(membersToRecipients([member({ userId: 'borrado' })], users)).toEqual(
      [],
    )
  })

  it('resuelve un miembro externo con su nombre', () => {
    const result = membersToRecipients(
      [member({ email: 'it@proveedor.com', name: 'Soporte IT' })],
      users,
    )
    expect(result).toEqual([
      { email: 'it@proveedor.com', name: 'Soporte IT' },
    ])
  })

  it('descarta miembros sin user ni email utilizable', () => {
    expect(membersToRecipients([member({ email: '   ' })], users)).toEqual([])
  })
})

describe('dedupeRecipients', () => {
  it('deduplica ignorando mayúsculas y espacios', () => {
    const result = dedupeRecipients([
      { email: 'Ana@Memoob.com', name: 'Ana' },
      { email: ' ana@memoob.com ', name: 'Ana duplicada' },
      { email: 'beto@memoob.com', name: 'Beto' },
    ])

    expect(result).toEqual([
      { email: 'Ana@Memoob.com', name: 'Ana' },
      { email: 'beto@memoob.com', name: 'Beto' },
    ])
  })

  it('gana la primera aparición', () => {
    const result = dedupeRecipients([
      { email: 'ana@memoob.com', name: 'Ana Pérez' },
      { email: 'ana@memoob.com', name: 'Externo' },
    ])
    expect(result[0].name).toBe('Ana Pérez')
  })

  it('completa el nombre vacío con el email', () => {
    expect(dedupeRecipients([{ email: 'x@y.com', name: '' }])).toEqual([
      { email: 'x@y.com', name: 'x@y.com' },
    ])
  })
})

describe('resolveRecipients', () => {
  const rules = [
    rule({ id: 'r1', groupId: 'g-producto' }),
    rule({ id: 'r2', groupId: 'g-it', productTypeId: 'pt-portal' }),
  ]

  const members = [
    member({ id: 'm1', groupId: 'g-producto', userId: 'u1' }),
    member({
      id: 'm2',
      groupId: 'g-it',
      email: 'ANA@memoob.com',
      name: 'Ana externa',
    }),
    member({ id: 'm3', groupId: 'g-otro', email: 'nadie@memoob.com' }),
  ]

  it('junta los miembros de todos los grupos alcanzados y deduplica', () => {
    const result = resolveRecipients({
      rules,
      members,
      users,
      event: 'STAGE_COMPLETED',
      productTypeId: 'pt-portal',
    })

    expect(result).toEqual([{ email: 'ana@memoob.com', name: 'Ana Pérez' }])
  })

  it('ignora los grupos que no tienen regla para el evento', () => {
    const result = resolveRecipients({
      rules,
      members,
      users,
      event: 'STAGE_COMPLETED',
      productTypeId: 'pt-generico',
    })

    expect(result.map((r) => r.email)).toEqual(['ana@memoob.com'])
  })

  it('sin reglas que matcheen devuelve lista vacía (no-op)', () => {
    expect(
      resolveRecipients({
        rules,
        members,
        users,
        event: 'READY_FOR_PRODUCTION',
        productTypeId: 'pt-portal',
      }),
    ).toEqual([])
  })

  it('con reglas pero grupos vacíos devuelve lista vacía', () => {
    expect(
      resolveRecipients({
        rules,
        members: [],
        users,
        event: 'STAGE_COMPLETED',
        productTypeId: null,
      }),
    ).toEqual([])
  })
})

describe('MailGroupMemberSchema', () => {
  it('acepta un usuario de la app', () => {
    expect(
      MailGroupMemberSchema.safeParse({ kind: 'user', userId: 'u1' }).success,
    ).toBe(true)
  })

  it('rechaza un usuario sin id', () => {
    expect(
      MailGroupMemberSchema.safeParse({ kind: 'user', userId: '' }).success,
    ).toBe(false)
  })

  it('acepta un externo con email válido', () => {
    expect(
      MailGroupMemberSchema.safeParse({
        kind: 'external',
        email: 'it@proveedor.com',
        name: 'Soporte',
      }).success,
    ).toBe(true)
  })

  it('rechaza un externo con email inválido', () => {
    const result = MailGroupMemberSchema.safeParse({
      kind: 'external',
      email: 'no-es-un-mail',
    })
    expect(result.success).toBe(false)
  })

  it('rechaza un externo sin email', () => {
    expect(
      MailGroupMemberSchema.safeParse({ kind: 'external', email: '' }).success,
    ).toBe(false)
  })
})

describe('MailGroupSchema / NotifyEventSchema', () => {
  it('exige nombre de grupo', () => {
    expect(MailGroupSchema.safeParse({ name: '  ' }).success).toBe(false)
    expect(MailGroupSchema.safeParse({ name: 'Soporte' }).success).toBe(true)
  })

  it('acepta el body de un evento válido', () => {
    expect(
      NotifyEventSchema.safeParse({
        event: 'STAGE_COMPLETED',
        productId: 'p1',
        stageId: 's1',
      }).success,
    ).toBe(true)
  })

  it('rechaza eventos que la app no dispara (PRODUCT_LIVE tiene su flujo)', () => {
    expect(
      NotifyEventSchema.safeParse({
        event: 'PRODUCT_LIVE',
        productId: 'p1',
      }).success,
    ).toBe(false)
  })

  it('rechaza un body sin productId', () => {
    expect(
      NotifyEventSchema.safeParse({ event: 'READY_FOR_PRODUCTION' }).success,
    ).toBe(false)
  })
})
