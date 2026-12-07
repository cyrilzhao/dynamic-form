import { getFieldOrder } from '../getFieldOrder'

describe('getFieldOrder', () => {
  const properties = {
    username: { type: 'string' },
    email: { type: 'string' },
    remark: { type: 'string' },
  }

  it('未配置 order 时使用 properties 的原始顺序', () => {
    expect(getFieldOrder({ properties })).toEqual([
      'username',
      'email',
      'remark',
    ])
  })

  it('空 order 将所有字段按原始顺序追加', () => {
    expect(getFieldOrder({ properties, order: [] })).toEqual([
      'username',
      'email',
      'remark',
    ])
  })

  it('兼容原有字符串排序并将遗漏字段追加到末尾', () => {
    expect(getFieldOrder({ properties, order: ['remark', 'email'] })).toEqual([
      'remark',
      'email',
      'username',
    ])
  })

  it('跳过独立展示组件并递归提取多层分组内的字段', () => {
    expect(
      getFieldOrder({
        properties,
        order: [
          {
            id: 'notice',
            component: 'notice',
            props: { message: 'Please review your account.' },
          },
          {
            id: 'account',
            component: 'collapsible-section',
            children: [
              'email',
              {
                id: 'profile',
                component: 'section',
                children: ['username'],
              },
            ],
          },
        ],
      }),
    ).toEqual(['email', 'username', 'remark'])
  })

  it('跨分组重复引用只保留首次出现的位置并忽略未知字段', () => {
    expect(
      getFieldOrder({
        properties,
        order: [
          'missing',
          'email',
          {
            id: 'account',
            component: 'section',
            children: ['email', 'remark', 'missing'],
          },
          'remark',
        ],
      }),
    ).toEqual(['email', 'remark', 'username'])
  })

  it('保留隐藏字段的声明位置，由后续字段解析处理显隐', () => {
    expect(
      getFieldOrder({
        properties: {
          ...properties,
          secret: { type: 'string', ui: { hidden: true } },
        },
        order: [
          {
            id: 'account',
            component: 'section',
            children: ['secret', 'email'],
          },
        ],
      }),
    ).toEqual(['secret', 'email', 'username', 'remark'])
  })

  it('缺少 properties 时没有有效字段', () => {
    expect(getFieldOrder({ order: ['email'] })).toEqual([])
    expect(getFieldOrder({ properties: {}, order: ['email'] })).toEqual([])
  })

  it('不将原型属性误认为已定义字段', () => {
    expect(
      getFieldOrder({
        properties,
        order: ['toString', 'constructor', 'email'],
      }),
    ).toEqual(['email', 'username', 'remark'])
  })

  it('不修改传入的排序、分组或字段定义', () => {
    const children = Object.freeze(['email'])
    const group = Object.freeze({
      id: 'account',
      component: 'section',
      children,
    })
    const order = Object.freeze([group, 'remark'])
    const frozenProperties = Object.freeze({ ...properties })

    expect(getFieldOrder({ properties: frozenProperties, order })).toEqual([
      'email',
      'remark',
      'username',
    ])
    expect(order).toEqual([group, 'remark'])
    expect(children).toEqual(['email'])
    expect(Object.keys(frozenProperties)).toEqual([
      'username',
      'email',
      'remark',
    ])
  })

  it('只识别 children 的字段引用，不把节点标识和展示参数算作字段', () => {
    expect(
      getFieldOrder({
        properties,
        order: [
          {
            id: 'remark',
            component: 'username',
            props: { children: ['remark'], field: 'username' },
            children: ['email'],
          },
        ],
      }),
    ).toEqual(['email', 'username', 'remark'])
  })

  it('真实嵌套对象是当前作用域的一个字段，不展开其内部 properties', () => {
    expect(
      getFieldOrder({
        properties: {
          profile: {
            type: 'object',
            properties,
            ui: { order: ['remark', 'email'] },
          },
          remark: { type: 'string' },
        },
        order: [
          { id: 'group', component: 'section', children: ['email', 'profile'] },
        ],
      }),
    ).toEqual(['profile', 'remark'])
  })
})
