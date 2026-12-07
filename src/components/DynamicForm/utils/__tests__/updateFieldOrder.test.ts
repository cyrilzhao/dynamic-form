import { updateFieldOrder } from '../updateFieldOrder'
import type { UIOrderItem } from '../../types/uiOrder'

describe('updateFieldOrder', () => {
  const order: UIOrderItem[] = [
    'email',
    {
      id: 'account',
      component: 'section',
      props: { title: 'email' },
      children: [
        'username',
        { id: 'inner', component: 'section', children: ['email'] },
      ],
    },
  ]

  it('递归重命名真实字段引用，保留展示节点参数及原始输入', () => {
    expect(
      updateFieldOrder({ order, fieldName: 'email', newFieldName: 'mail' }),
    ).toEqual([
      'mail',
      {
        id: 'account',
        component: 'section',
        props: { title: 'email' },
        children: [
          'username',
          { id: 'inner', component: 'section', children: ['mail'] },
        ],
      },
    ])
    expect(order[0]).toBe('email')
  })

  it('删除全部对应字段引用，但保留空展示分组', () => {
    expect(updateFieldOrder({ order, fieldName: 'email' })).toEqual([
      {
        id: 'account',
        component: 'section',
        props: { title: 'email' },
        children: [
          'username',
          { id: 'inner', component: 'section', children: [] },
        ],
      },
    ])
  })

  it('深层冻结输入可以安全更新，展示参数中的 children 不被视为字段引用', () => {
    const props = Object.freeze({ children: Object.freeze(['email']) })
    const leaf = Object.freeze({ id: 'email', component: 'email', props })
    const children = Object.freeze(['email', leaf])
    const frozenOrder = Object.freeze([
      { id: 'group', component: 'section', children },
    ])
    expect(
      updateFieldOrder({
        order: frozenOrder,
        fieldName: 'email',
        newFieldName: 'mail',
      }),
    ).toEqual([{ id: 'group', component: 'section', children: ['mail', leaf] }])
    expect(children).toEqual(['email', leaf])
    expect(props.children).toEqual(['email'])
  })

  it('无匹配时保留叶节点和已有空组，空布局可安全删除字段', () => {
    const unrelated: UIOrderItem[] = [
      { id: 'notice', component: 'notice' },
      { id: 'empty', component: 'section', children: [] },
      'remark',
    ]
    expect(updateFieldOrder({ order: unrelated, fieldName: 'email' })).toEqual(
      unrelated,
    )
    expect(
      updateFieldOrder({ order: [], fieldName: 'email', newFieldName: 'mail' }),
    ).toEqual([])
  })
})
