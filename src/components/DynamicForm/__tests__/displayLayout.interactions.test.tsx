import '@testing-library/jest-dom'
import React from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { DynamicForm } from '../DynamicForm'
import type { ExtendedJSONSchema } from '../types/schema'
import type { DisplayComponentProps } from '../types/uiOrder'
import {
  refreshLinkage,
  renderDynamicForm,
  setFieldValue,
  setupDynamicFormTest,
} from '../__testUtils__/linkageTestHelpers'

beforeAll(setupDynamicFormTest)

const Section = ({
  title,
  children,
  collapsed,
  onCollapsedChange,
  errorCount,
}: DisplayComponentProps & { title: string }) => (
  <section aria-label={title}>
    <button type="button" onClick={() => onCollapsedChange(!collapsed)}>
      {collapsed ? 'Expand' : 'Collapse'} {title}
    </button>
    <output aria-label={`${title} errors`}>{errorCount}</output>
    {children}
  </section>
)

const displayComponents = { section: Section }
const accountSchema: ExtendedJSONSchema = {
  type: 'object',
  properties: {
    email: { type: 'string', title: 'Email' },
    username: { type: 'string', title: 'Username' },
  },
  required: ['email'],
  ui: {
    order: [
      {
        id: 'account',
        component: 'section',
        props: { title: 'Account', defaultCollapsed: true },
        children: ['email', 'username'],
      },
    ],
  },
}

describe('展示分组折叠与错误交互', () => {
  it('提交失败展开全部错误祖先，且不展开无错误的兄弟组', async () => {
    const onSubmit = jest.fn()
    const { container } = renderDynamicForm({
      props: {
        schema: {
          ...accountSchema,
          ui: {
            order: [
              {
                id: 'outer',
                component: 'section',
                props: { title: 'Outer', defaultCollapsed: true },
                children: accountSchema.ui!.order,
              },
              {
                id: 'other',
                component: 'section',
                props: { title: 'Other', defaultCollapsed: true },
                children: [],
              },
            ],
          },
        },
        displayComponents,
        onSubmit,
      },
    })
    const email = container.querySelector('input[name="email"]')!
    expect(email).not.toBeVisible()
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(email).toBeVisible())
    expect(screen.getByRole('button', { name: 'Collapse Outer' })).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Collapse Account' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Expand Other' })).toBeVisible()
    expect(screen.getByLabelText('Outer errors')).toHaveTextContent('1')
    expect(screen.getByLabelText('Account errors')).toHaveTextContent('1')
    expect(screen.getByLabelText('Other errors')).toHaveTextContent('0')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('手动折叠有错的组后，再次提交相同错误仍会展开', async () => {
    const { container } = renderDynamicForm({
      props: { schema: accountSchema, displayComponents },
    })
    const form = container.querySelector('form')!
    const email = container.querySelector('input[name="email"]')!
    fireEvent.submit(form)
    await waitFor(() => expect(email).toBeVisible())
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Account' }))
    expect(email).not.toBeVisible()
    fireEvent.submit(form)
    await waitFor(() => expect(email).toBeVisible())
    expect(screen.getByLabelText('Account errors')).toHaveTextContent('1')
  })

  it('外部设置和清除错误会更新组内计数，独立提示不继承字段错误', async () => {
    const { formRef } = renderDynamicForm({
      props: {
        schema: {
          ...accountSchema,
          ui: {
            order: [
              ...accountSchema.ui!.order!,
              {
                id: 'notice',
                component: 'section',
                props: { title: 'Notice' },
              },
            ],
          },
        },
        displayComponents,
      },
    })
    act(() => {
      formRef.current!.setError('email', {
        type: 'manual',
        message: 'Invalid email',
      })
      formRef.current!.setError('username', {
        type: 'manual',
        message: 'Invalid username',
      })
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Account errors')).toHaveTextContent('2'),
    )
    expect(screen.getByLabelText('Notice errors')).toHaveTextContent('0')
    act(() => formRef.current!.clearErrors('email'))
    await waitFor(() =>
      expect(screen.getByLabelText('Account errors')).toHaveTextContent('1'),
    )
    act(() => formRef.current!.clearErrors())
    await waitFor(() =>
      expect(screen.getByLabelText('Account errors')).toHaveTextContent('0'),
    )
  })

  it('折叠期间 setValues 和 reset 更新实际输入，保持挂载且可正常提交', async () => {
    const onSubmit = jest.fn()
    const { container, formRef } = renderDynamicForm({
      props: { schema: accountSchema, displayComponents, onSubmit },
    })
    const email = container.querySelector('input[name="email"]')!
    act(() =>
      formRef.current!.setValues({ email: 'set@example.com', username: 'set' }),
    )
    expect(email).toHaveValue('set@example.com')
    expect(email).not.toBeVisible()
    act(() =>
      formRef.current!.reset({ email: 'reset@example.com', username: 'reset' }),
    )
    expect(container.querySelector('input[name="email"]')).toBe(email)
    expect(email).toHaveValue('reset@example.com')
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        email: 'reset@example.com',
        username: 'reset',
      }),
    )
    expect(email).not.toBeVisible()
  })

  it('用户编辑后反复折叠不丢值、不触发额外数据变更', async () => {
    const onChange = jest.fn()
    const { container, formRef } = renderDynamicForm({
      props: { schema: accountSchema, displayComponents, onChange },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Expand Account' }))
    const email = container.querySelector('input[name="email"]')!
    fireEvent.change(email, { target: { value: 'edited@example.com' } })
    await waitFor(() =>
      expect(formRef.current!.getValues().email).toBe('edited@example.com'),
    )
    const changeCount = onChange.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Account' }))
    expect(email).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Expand Account' }))
    expect(container.querySelector('input[name="email"]')).toBe(email)
    expect(email).toBeVisible()
    expect(email).toHaveValue('edited@example.com')
    expect(onChange).toHaveBeenCalledTimes(changeCount)
  })

  it('稳定 id 的节点更新参数保留用户折叠状态，重新挂载按默认值初始化', () => {
    const { container, rerender } = renderDynamicForm({
      props: { schema: accountSchema, displayComponents },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Expand Account' }))
    const nextSchema: ExtendedJSONSchema = {
      ...accountSchema,
      ui: {
        order: [
          {
            id: 'account',
            component: 'section',
            props: { title: 'Updated', defaultCollapsed: true },
            children: ['email'],
          },
        ],
      },
    }
    rerender(
      <DynamicForm schema={nextSchema} displayComponents={displayComponents} />,
    )
    expect(
      screen.getByRole('button', { name: 'Collapse Updated' }),
    ).toBeVisible()
    expect(container.querySelector('input[name="email"]')).toBeVisible()
    rerender(
      <DynamicForm
        schema={{ ...nextSchema, ui: { order: [] } }}
        displayComponents={displayComponents}
      />,
    )
    rerender(
      <DynamicForm schema={nextSchema} displayComponents={displayComponents} />,
    )
    expect(screen.getByRole('button', { name: 'Expand Updated' })).toBeVisible()
    expect(container.querySelector('input[name="email"]')).not.toBeVisible()
  })

  it('数组项的错误与折叠状态按行隔离', async () => {
    const { container } = renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: {
            contacts: {
              type: 'array',
              title: 'Contacts',
              items: accountSchema,
            },
          },
        },
        displayComponents,
        defaultValues: {
          contacts: [{ email: '' }, { email: 'valid@example.com' }],
        },
      },
    })
    const first = container.querySelector('input[name="contacts.0.email"]')!
    const second = container.querySelector('input[name="contacts.1.email"]')!
    expect(first).not.toBeVisible()
    expect(second).not.toBeVisible()
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(first).toBeVisible())
    expect(second).not.toBeVisible()
    const groups = screen.getAllByRole('region', { name: 'Account' })
    expect(
      within(groups[0]).getByLabelText('Account errors'),
    ).toHaveTextContent('1')
    expect(
      within(groups[1]).getByLabelText('Account errors'),
    ).toHaveTextContent('0')
  })
})

describe('展示组件契约与字段归属', () => {
  it('父子对象同名字段各自排序，视觉分组不会穿透真实对象作用域', async () => {
    const onSubmit = jest.fn()
    const { container } = renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: {
            email: { type: 'string', title: 'Root Email' },
            profile: {
              ...accountSchema,
              ui: {
                order: [
                  {
                    id: 'inner',
                    component: 'section',
                    props: { title: 'Inner' },
                    children: ['email'],
                  },
                ],
              },
            },
          },
          ui: {
            order: [
              {
                id: 'outer',
                component: 'section',
                props: { title: 'Outer' },
                children: ['username', 'profile'],
              },
              'email',
            ],
          },
        },
        defaultValues: {
          email: 'root@example.com',
          profile: { email: 'nested@example.com', username: 'alice' },
        },
        displayComponents,
        onSubmit,
      },
    })
    const outer = screen.getByRole('region', { name: 'Outer' })
    const inner = screen.getByRole('region', { name: 'Inner' })
    expect(inner.querySelector('input[name="profile.email"]')).toHaveValue(
      'nested@example.com',
    )
    expect(inner.querySelector('input[name="profile.username"]')).toBeNull()
    expect(outer.querySelector('input[name="profile.username"]')).toHaveValue(
      'alice',
    )
    expect(outer.querySelector('input[name="email"]')).toBeNull()
    expect(container.querySelectorAll('input')).toHaveLength(3)
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        email: 'root@example.com',
        profile: { email: 'nested@example.com', username: 'alice' },
      }),
    )
  })

  it('Schema 联动切换后采用新的嵌套布局，跳过失效引用并追加新增字段', async () => {
    const nextSchema: ExtendedJSONSchema = {
      type: 'object',
      properties: {
        email: { type: 'string', title: 'Email' },
        remark: { type: 'string', title: 'Remark' },
      },
      ui: {
        order: [
          {
            id: 'next',
            component: 'section',
            props: { title: 'Next' },
            children: ['username', 'email'],
          },
        ],
      },
    }
    const schema: ExtendedJSONSchema = {
      type: 'object',
      properties: {
        mode: { type: 'string', title: 'Mode', default: 'initial' },
        profile: {
          ...accountSchema,
          ui: {
            ...accountSchema.ui,
            linkages: [
              {
                type: 'schema',
                dependencies: ['#/properties/mode'],
                fulfill: { function: 'getProfileSchema' },
              },
            ],
          },
        },
      },
    }
    const { container, formRef } = renderDynamicForm({
      props: {
        schema,
        displayComponents,
        defaultValues: { profile: { email: 'retained@example.com' } },
        linkageFunctions: {
          getProfileSchema: ({ formData }) =>
            formData.mode === 'next' ? nextSchema : accountSchema,
        },
      },
    })
    await refreshLinkage({ formRef })
    expect(screen.getByRole('region', { name: 'Account' })).toBeInTheDocument()
    await setFieldValue({ formRef, name: 'mode', value: 'next' })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Account' })).toBeNull(),
    )
    const next = screen.getByRole('region', { name: 'Next' })
    expect(next.querySelector('input[name="profile.email"]')).toHaveValue(
      'retained@example.com',
    )
    expect(next.querySelector('input[name="profile.remark"]')).toBeNull()
    const remark = container.querySelector('input[name="profile.remark"]')!
    expect(remark).toBeVisible()
    fireEvent.change(remark, { target: { value: 'New remark' } })
    expect(formRef.current!.getValues().profile).toMatchObject({
      email: 'retained@example.com',
      remark: 'New remark',
    })
    expect(container.querySelector('input[name="profile.username"]')).toBeNull()
    expect(
      Array.from(container.querySelectorAll('input')).map(
        (input) => input.name,
      ),
    ).toEqual(['mode', 'profile.email', 'profile.remark'])
    await setFieldValue({ formRef, name: 'mode', value: 'initial' })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(
        screen.getByRole('region', { name: 'Account' }),
      ).toBeInTheDocument(),
    )
    expect(screen.queryByRole('region', { name: 'Next' })).toBeNull()
  })

  it('运行时属性优先于静态参数，叶节点不接收伪造的 children', () => {
    const Contract = ({
      nodeId,
      children,
      collapsed,
      onCollapsedChange,
      errorCount,
    }: DisplayComponentProps) => (
      <section aria-label={nodeId}>
        <output>{errorCount}</output>
        <button type="button" onClick={() => onCollapsedChange(!collapsed)}>
          {collapsed ? 'Expand' : 'Collapse'} {nodeId}
        </button>
        {children === undefined ? <p>Leaf content</p> : children}
      </section>
    )
    const fakeToggle = jest.fn()
    const { container } = renderDynamicForm({
      props: {
        schema: {
          ...accountSchema,
          ui: {
            order: [
              {
                id: 'real-group',
                component: 'contract',
                props: {
                  nodeId: 'fake',
                  children: 'Fake children',
                  collapsed: true,
                  onCollapsedChange: fakeToggle,
                  errorCount: 99,
                },
                children: ['email'],
              },
              {
                id: 'leaf',
                component: 'contract',
                props: { children: 'Fake children' },
              },
            ],
          },
        },
        displayComponents: { contract: Contract },
      },
    })
    expect(screen.queryByText('Fake children')).toBeNull()
    expect(screen.getByText('Leaf content')).toBeVisible()
    expect(
      within(screen.getByRole('region', { name: 'real-group' })).getByRole(
        'status',
      ),
    ).toHaveTextContent('0')
    const email = container.querySelector('input[name="email"]')!
    expect(email).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse real-group' }))
    expect(email).not.toBeVisible()
    expect(fakeToggle).not.toHaveBeenCalled()
  })

  it('同名字段只属于首次引用的组，遗漏字段追加到所有展示节点之后', () => {
    const { container } = renderDynamicForm({
      props: {
        schema: {
          ...accountSchema,
          ui: {
            order: [
              {
                id: 'first',
                component: 'section',
                props: { title: 'First' },
                children: ['missing', 'email'],
              },
              {
                id: 'second',
                component: 'section',
                props: { title: 'Second' },
                children: ['email', 'missing'],
              },
            ],
          },
        },
        displayComponents,
      },
    })
    const first = screen.getByRole('region', { name: 'First' })
    const second = screen.getByRole('region', { name: 'Second' })
    expect(first.querySelector('input[name="email"]')).toBeInTheDocument()
    expect(second.querySelector('input')).toBeNull()
    expect(container.querySelectorAll('input[name="email"]')).toHaveLength(1)
    const username = container.querySelector('input[name="username"]')!
    expect(username.closest('[data-display-id]')).toBeNull()
    expect(
      second.compareDocumentPosition(username) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('组件注册表更新后使用新实现，原型属性不视为已注册组件', () => {
    const Old = () => <p>Old notice</p>
    const Next = () => <p>New notice</p>
    const schema: ExtendedJSONSchema = {
      type: 'object',
      ui: {
        order: [
          { id: 'notice', component: 'notice' },
          { id: 'prototype', component: 'toString' },
        ],
      },
    }
    const { rerender } = renderDynamicForm({
      props: { schema, displayComponents: { notice: Old } },
    })
    expect(screen.getByText('Old notice')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Display component "toString" not found.',
    )
    rerender(
      <DynamicForm schema={schema} displayComponents={{ notice: Next }} />,
    )
    expect(screen.queryByText('Old notice')).toBeNull()
    expect(screen.getByText('New notice')).toBeVisible()
  })
})
