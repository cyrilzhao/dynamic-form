import { normalizeSchemaNumericValues } from '../schemaBuilderUtils'
import { isExtendedJSONSchema } from '../validateExtendedJSONSchema'
import type { ExtendedJSONSchema } from '../../../DynamicForm/types/schema'

describe('SchemaBuilder 展示布局导入', () => {
  it('不把展示组件参数中的同名数字关键字当成 Schema 约束修改', () => {
    const schema = {
      type: 'object' as const,
      properties: { email: { type: 'string' as const } },
      ui: {
        order: [
          {
            id: 'notice',
            component: 'notice',
            props: { minimum: 'Contact support', maxLength: '10' },
          },
        ],
      },
    }
    expect(normalizeSchemaNumericValues(schema)).toEqual(schema)
  })

  it.each([
    null,
    1,
    { id: 'x' },
    { id: 'x', component: 'section', children: [1] },
  ])('拒绝会导致布局解析失败的排序项 %p', (item) => {
    expect(
      isExtendedJSONSchema({
        type: 'object',
        properties: {},
        ui: { order: [item] },
      }),
    ).toBe(false)
  })

  it.each([
    ['旧版字符串排序', ['email', 'remark']],
    ['空排序', []],
    ['独立叶节点', [{ id: 'notice', component: 'notice' }]],
    [
      '空分组',
      [{ id: 'empty', component: 'section', props: {}, children: [] }],
    ],
    ['未知和重复字段由布局层处理', ['unknown', 'email', 'email']],
    [
      '多层混合布局',
      [
        'remark',
        {
          id: 'outer',
          component: 'section',
          children: [
            { id: 'inner', component: 'section', children: ['email'] },
          ],
        },
      ],
    ],
    [
      '展示参数无需符合 Schema 结构',
      [
        {
          id: 'notice',
          component: 'notice',
          props: {
            children: [null, 1],
            minimum: 'Help',
            nested: { type: 'custom' },
          },
        },
      ],
    ],
  ])('接受合法布局：%s', (_description, order) => {
    expect(isExtendedJSONSchema({ type: 'object', ui: { order } })).toBe(true)
  })

  it.each([
    ['非数组 order', 'email'],
    ['null order', null],
    ['数组类型节点', [[]]],
    ['布尔类型节点', [true]],
    ['缺失 id', [{ component: 'notice' }]],
    ['空 id', [{ id: '', component: 'notice' }]],
    ['非字符串 id', [{ id: 1, component: 'notice' }]],
    ['空 component', [{ id: 'notice', component: '' }]],
    ['非字符串 component', [{ id: 'notice', component: false }]],
    ['null props', [{ id: 'notice', component: 'notice', props: null }]],
    ['数组 props', [{ id: 'notice', component: 'notice', props: [] }]],
    ['非对象 props', [{ id: 'notice', component: 'notice', props: 'message' }]],
    ['null children', [{ id: 'group', component: 'section', children: null }]],
    [
      '非数组 children',
      [{ id: 'group', component: 'section', children: 'email' }],
    ],
    [
      '深层非法节点',
      [
        {
          id: 'outer',
          component: 'section',
          children: [{ id: 'inner', component: 'section', children: [false] }],
        },
      ],
    ],
  ])('拒绝非法布局：%s', (_description, order) => {
    expect(isExtendedJSONSchema({ type: 'object', ui: { order } })).toBe(false)
  })

  it.each(['object', 'array'] as const)(
    '递归校验 %s 子对象的布局，而非只校验根 order',
    (type) => {
      const child = {
        type: 'object',
        ui: {
          order: [{ id: 'invalid', component: 'section', children: [42] }],
        },
      }
      const schema = {
        type: 'object',
        ui: { order: ['profile'] },
        properties: {
          profile: type === 'object' ? child : { type: 'array', items: child },
        },
      }
      expect(isExtendedJSONSchema(schema)).toBe(false)
      child.ui.order[0].children = []
      expect(isExtendedJSONSchema(schema)).toBe(true)
    },
  )

  it('递归保留展示参数原值，同时规范化真实字段的数字约束且不修改输入', () => {
    // JSON 导入的数字约束可能是字符串，规范化正是为此边界提供兼容。
    const schema = {
      type: 'object',
      properties: {
        contacts: {
          type: 'array',
          minItems: '2',
          items: {
            type: 'object',
            properties: { age: { type: 'number', minimum: '18' } },
            ui: {
              order: [
                {
                  id: 'group',
                  component: 'section',
                  children: [
                    {
                      id: 'notice',
                      component: 'notice',
                      props: {
                        minimum: 'Help',
                        maxLength: '10',
                        children: [{ maximum: 'Do not change' }],
                        nested: { minItems: '3' },
                      },
                    },
                    'age',
                  ],
                },
              ],
            },
          },
        },
      },
    }
    const original = JSON.parse(JSON.stringify(schema))
    const normalized = normalizeSchemaNumericValues(
      schema as unknown as ExtendedJSONSchema,
    )
    const contacts = normalized.properties!.contacts
    const item = contacts.items as ExtendedJSONSchema
    expect(contacts.minItems).toBe(2)
    expect(item.properties!.age.minimum).toBe(18)
    expect(item.ui!.order).toEqual(schema.properties.contacts.items.ui.order)
    expect(schema).toEqual(original)
  })
})
