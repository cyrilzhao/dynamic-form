import '@testing-library/jest-dom'
import React from 'react'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { DynamicForm } from '../DynamicForm'
import type { DisplayComponentProps } from '../types/uiOrder'
import type { ExtendedJSONSchema } from '../types/schema'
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
}: DisplayComponentProps & { title: string }) => (
  <section aria-label={title}>
    <h2>{title}</h2>
    <button type="button" onClick={() => onCollapsedChange(!collapsed)}>
      {collapsed ? 'Expand' : 'Collapse'} {title}
    </button>
    {children}
  </section>
)

const Notice = ({ message }: { message: string }) => <p>{message}</p>
const displayComponents = { section: Section, notice: Notice }

const schema: ExtendedJSONSchema = {
  type: 'object',
  properties: {
    username: { type: 'string', title: 'Username' },
    email: { type: 'string', title: 'Email' },
    remark: { type: 'string', title: 'Remark' },
  },
  ui: {
    order: [
      {
        id: 'notice',
        component: 'notice',
        props: { message: 'Account notice' },
      },
      {
        id: 'account',
        component: 'section',
        props: { title: 'Account' },
        children: ['email', 'username', 'email'],
      },
    ],
  },
}

describe('DynamicForm 展示布局', () => {
  it('将字段放进自定义容器，补齐遗漏字段，提交时保持原始数据结构', async () => {
    const onSubmit = jest.fn()
    const values = {
      username: 'alice',
      email: 'a@example.com',
      remark: 'Hello',
    }
    const { container, formRef } = renderDynamicForm({
      props: { schema, displayComponents, defaultValues: values, onSubmit },
    })

    const group = screen.getByRole('region', { name: 'Account' })
    expect(group.querySelector('input[name="email"]')).toBeInTheDocument()
    expect(group.querySelector('input[name="remark"]')).toBeNull()
    expect(
      Array.from(container.querySelectorAll('input')).map(
        (input) => input.name,
      ),
    ).toEqual(['email', 'username', 'remark'])
    expect(screen.getByText('Account notice')).toBeInTheDocument()
    expect(formRef.current!.getValues()).toEqual(values)

    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(values))
  })

  it('字段静态隐藏后仍保留独立提示和空分组，不在末尾重新渲染', () => {
    renderDynamicForm({
      props: {
        displayComponents,
        schema: {
          ...schema,
          properties: {
            username: { type: 'string', ui: { hidden: true } },
            email: { type: 'string', ui: { hidden: true } },
          },
        },
      },
    })
    expect(screen.getByText('Account notice')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Account' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('联动显隐只作用于字段，恢复后仍回到原分组', async () => {
    const { container, formRef } = renderDynamicForm({
      props: {
        displayComponents,
        schema: {
          ...schema,
          properties: {
            ...schema.properties,
            username: {
              type: 'string',
              title: 'Username',
              ui: {
                linkages: [
                  {
                    type: 'visibility',
                    dependencies: ['email'],
                    when: { field: 'email', operator: 'isNotEmpty' },
                    fulfill: { state: { visible: true } },
                    otherwise: { state: { visible: false } },
                  },
                ],
              },
            },
          },
        },
      },
    })
    await refreshLinkage({ formRef })
    expect(container.querySelector('input[name="username"]')).toBeNull()
    expect(screen.getByText('Account notice')).toBeInTheDocument()
    await setFieldValue({ formRef, name: 'email', value: 'a@example.com' })
    await refreshLinkage({ formRef })
    expect(
      screen
        .getByRole('region', { name: 'Account' })
        .querySelector('input[name="username"]'),
    ).toBeInTheDocument()
  })

  it('折叠保持字段挂载和值，校验失败会展开分组', async () => {
    const { container, formRef } = renderDynamicForm({
      props: {
        displayComponents,
        schema: {
          ...schema,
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
        },
        defaultValues: { username: 'alice' },
      },
    })
    const input = container.querySelector('input[name="email"]')!
    expect(input).toBeInTheDocument()
    expect(input).not.toBeVisible()
    expect(formRef.current!.getValues().username).toBe('alice')
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(input).toBeVisible())
    expect(
      screen.getByRole('button', { name: 'Collapse Account' }),
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Account' }))
    expect(input).not.toBeVisible()
    expect(formRef.current!.getValues().username).toBe('alice')
  })

  it('嵌套对象继承注册表，视觉分组不改变真实字段路径', () => {
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: { profile: { ...schema, title: 'Profile' } },
        },
        displayComponents,
        defaultValues: { profile: { email: 'a@example.com' } },
      },
    })
    expect(screen.getByText('Account notice')).toBeInTheDocument()
    expect(container.querySelector('input[name="profile.email"]')).toBeTruthy()
    expect(formRef.current!.getValues()).toMatchObject({
      profile: { email: 'a@example.com' },
    })
  })

  it('未知组件明确提示错误并保留分组子字段', () => {
    renderDynamicForm({ props: { schema } })
    expect(
      screen.getAllByRole('alert').map((item) => item.textContent),
    ).toEqual([
      'Display component "notice" not found.',
      'Display component "section" not found.',
    ])
    expect(screen.getAllByRole('textbox')[0]).toHaveAttribute('name', 'email')
    expect(screen.getAllByRole('textbox')).toHaveLength(3)
  })

  it('没有数据字段时也能渲染独立展示内容', () => {
    renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          ui: {
            order: [
              {
                id: 'notice',
                component: 'notice',
                props: { message: 'Read only notice' },
              },
            ],
          },
        },
        displayComponents,
      },
    })
    expect(screen.getByText('Read only notice')).toBeVisible()
  })

  it('没有 properties 的嵌套对象也能渲染纯展示内容', () => {
    renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: {
            profile: {
              type: 'object',
              title: 'Profile',
              ui: {
                order: [
                  {
                    id: 'nested-notice',
                    component: 'notice',
                    props: { message: 'Nested notice' },
                  },
                ],
              },
            },
          },
        },
        displayComponents,
      },
    })
    expect(screen.getByText('Nested notice')).toBeVisible()
  })

  it('多列布局中的展示分组跨满整行，子字段继续使用 colSpan', () => {
    const { container } = renderDynamicForm({
      props: {
        schema: {
          ...schema,
          properties: {
            ...schema.properties,
            email: { type: 'string', title: 'Email', ui: { colSpan: 2 } },
          },
        },
        columnsCount: 2,
        displayComponents,
      },
    })
    const group = container.querySelector('[data-display-id="account"]')!
    expect(group).toHaveStyle({ gridColumn: '1 / -1' })
    expect(group.querySelector('.dynamic-form__display-fields')).toHaveStyle({
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
    })
    const input = group.querySelector('input[name="email"]')!
    expect(
      input
        .closest('.bp6-form-group')!
        .parentElement!.closest('.bp6-form-group'),
    ).toHaveStyle({ gridColumn: 'span 2' })
  })

  it('未注册的折叠组件仍显示子字段，避免配置错误导致字段无法访问', () => {
    renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: { email: { type: 'string', title: 'Email' } },
          ui: {
            order: [
              {
                id: 'account',
                component: 'missing',
                props: { defaultCollapsed: true },
                children: ['email'],
              },
            ],
          },
        },
      },
    })
    expect(screen.getByRole('textbox')).toBeVisible()
  })

  it('数组对象项继承展示组件，分别使用各自的字段作用域', () => {
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: {
            contacts: { type: 'array', title: 'Contacts', items: schema },
          },
        },
        displayComponents,
        defaultValues: {
          contacts: [{ email: 'a@example.com' }, { email: 'b@example.com' }],
        },
      },
    })
    expect(
      container.querySelector('input[name="contacts.0.email"]'),
    ).toBeTruthy()
    expect(
      container.querySelector('input[name="contacts.1.email"]'),
    ).toBeTruthy()
    expect(screen.getAllByText('Account notice')).toHaveLength(2)
    expect(formRef.current!.getValues()).toMatchObject({
      contacts: [{ email: 'a@example.com' }, { email: 'b@example.com' }],
    })
  })

  it('更新布局后移除旧展示节点，将新增的未引用字段追加到末尾', () => {
    const { container, rerender } = renderDynamicForm({
      props: { schema, displayComponents },
    })
    rerender(
      <DynamicForm
        schema={{
          ...schema,
          properties: {
            ...schema.properties,
            extra: { type: 'string', title: 'Extra' },
          },
          ui: {
            order: [
              'remark',
              {
                id: 'next',
                component: 'section',
                props: { title: 'Next' },
                children: ['username', 'email'],
              },
            ],
          },
        }}
        displayComponents={displayComponents}
      />,
    )
    expect(screen.queryByText('Account notice')).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Account' })).toBeNull()
    expect(
      Array.from(container.querySelectorAll('input')).map(
        (input) => input.name,
      ),
    ).toEqual(['remark', 'username', 'email', 'extra'])
  })

  it('独立内层表单使用自己的展示组件注册边界', () => {
    const InnerForm = () => (
      <DynamicForm
        schema={schema}
        renderAsForm={false}
        showSubmitButton={false}
      />
    )
    renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: {},
          ui: { order: [{ id: 'inner', component: 'inner' }] },
        },
        displayComponents: { ...displayComponents, inner: InnerForm },
      },
    })
    expect(screen.getAllByRole('alert')).toHaveLength(2)
  })
})
