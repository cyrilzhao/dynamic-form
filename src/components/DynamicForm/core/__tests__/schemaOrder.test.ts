import { SchemaParser } from '../SchemaParser'
import type { ExtendedJSONSchema } from '../../types/schema'

describe('SchemaParser ui.order', () => {
  it('将未声明字段按 properties 顺序追加', () => {
    expect(
      SchemaParser.parse({
        type: 'object',
        properties: {
          username: { type: 'string' },
          email: { type: 'string' },
          remark: { type: 'string' },
        },
        ui: { order: ['email'] },
      }).map((field) => field.name),
    ).toEqual(['email', 'username', 'remark'])
  })

  it('只解析展示分组内的真实字段，隐藏字段不再次追加', () => {
    const schema: ExtendedJSONSchema = {
      type: 'object',
      properties: {
        username: { type: 'string' },
        email: { type: 'string' },
        secret: { type: 'string', ui: { hidden: true } },
        remark: { type: 'string' },
      },
      required: ['email'],
      ui: {
        order: [
          { id: 'notice', component: 'notice' },
          {
            id: 'account',
            component: 'section',
            children: ['email', 'secret', 'email', 'missing'],
          },
          'username',
        ],
      },
    }

    const fields = SchemaParser.parse(schema, { parentPath: 'profile' })
    expect(fields.map((field) => field.name)).toEqual([
      'profile.email',
      'profile.username',
      'profile.remark',
    ])
    expect(fields[0].required).toBe(true)
  })
})
