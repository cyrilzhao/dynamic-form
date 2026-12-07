import '@testing-library/jest-dom'
import React from 'react'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { ExtendedJSONSchema } from '../types/schema'
import type { DisplayComponentProps } from '../types/uiOrder'
import {
  refreshLinkage,
  renderDynamicForm,
  setFieldValue,
  setupDynamicFormTest,
} from '../__testUtils__/linkageTestHelpers'

beforeAll(setupDynamicFormTest)

const createSchema = (
  properties: ExtendedJSONSchema['properties'],
): ExtendedJSONSchema => ({
  type: 'object',
  properties: {
    mode: { type: 'string', title: 'Mode', default: 'initial' },
    profile: {
      type: 'object',
      title: 'Profile',
      properties,
      ui: {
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
})

describe('Schema 联动新增字段的默认值', () => {
  it('新增字段的空字符串、0、false 和 null 默认值均可进入表单状态', async () => {
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: createSchema({}),
        linkageFunctions: {
          getProfileSchema: () => ({
            properties: {
              text: { type: 'string', title: 'Text', default: '' },
              count: { type: 'number', title: 'Count', default: 0 },
              enabled: { type: 'boolean', title: 'Enabled', default: false },
              nullable: { type: 'string', title: 'Nullable', default: null },
            },
          }),
        },
      },
    })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(formRef.current!.getValues().profile).toEqual({
        text: '',
        count: 0,
        enabled: false,
        nullable: null,
      }),
    )
    expect(container.querySelector('input[name="profile.text"]')).toHaveValue(
      '',
    )
    expect(
      container.querySelector('input[name="profile.enabled"]'),
    ).not.toBeChecked()
  })

  it('注册产生的 undefined 不覆盖默认值，输入回显、取值和提交一致', async () => {
    const onSubmit = jest.fn()
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: createSchema({ email: { type: 'string', title: 'Email' } }),
        defaultValues: { profile: { email: 'old@example.com' } },
        linkageFunctions: {
          getProfileSchema: ({ formData }) => ({
            properties:
              formData.mode === 'next'
                ? {
                    remark: {
                      type: 'string',
                      title: 'Remark',
                      default: 'New remark',
                    },
                  }
                : { email: { type: 'string', title: 'Email' } },
          }),
        },
        onSubmit,
      },
    })
    await refreshLinkage({ formRef })
    await setFieldValue({ formRef, name: 'mode', value: 'next' })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(
        container.querySelector('input[name="profile.remark"]'),
      ).toHaveValue('New remark'),
    )
    expect(formRef.current!.getValues().profile).toEqual({
      email: 'old@example.com',
      remark: 'New remark',
    })
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        mode: 'next',
        profile: { remark: 'New remark' },
      }),
    )
  })

  it('递归补齐已有深层对象中缺失的默认值，不重写已有输入', async () => {
    const initial: ExtendedJSONSchema['properties'] = {
      settings: {
        type: 'object',
        title: 'Settings',
        properties: { theme: { type: 'string', title: 'Theme' } },
      },
    }
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: createSchema(initial),
        defaultValues: { profile: { settings: { theme: 'custom' } } },
        linkageFunctions: {
          getProfileSchema: ({ formData }) => ({
            properties:
              formData.mode === 'next'
                ? {
                    settings: {
                      type: 'object',
                      title: 'Settings',
                      properties: {
                        theme: {
                          type: 'string',
                          title: 'Theme',
                          default: 'light',
                        },
                        locale: {
                          type: 'string',
                          title: 'Locale',
                          default: 'en',
                        },
                      },
                    },
                  }
                : initial,
          }),
        },
      },
    })
    await refreshLinkage({ formRef })
    await setFieldValue({ formRef, name: 'mode', value: 'next' })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(
        container.querySelector('input[name="profile.settings.locale"]'),
      ).toHaveValue('en'),
    )
    expect(
      container.querySelector('input[name="profile.settings.theme"]'),
    ).toHaveValue('custom')
    expect(formRef.current!.getValues().profile).toEqual({
      settings: { theme: 'custom', locale: 'en' },
    })
  })

  it('保留 null、空字符串、false、0 和空数组，不因新增默认值而覆盖', async () => {
    const properties: NonNullable<ExtendedJSONSchema['properties']> = {
      text: { type: 'string', title: 'Text' },
      nullable: { type: 'string', title: 'Nullable' },
      enabled: { type: 'boolean', title: 'Enabled' },
      count: { type: 'number', title: 'Count' },
      tags: { type: 'array', title: 'Tags', items: { type: 'string' } },
      config: { type: 'object', title: 'Config', properties: {} },
    }
    const values = {
      text: '',
      nullable: null,
      enabled: false,
      count: 0,
      tags: [],
      config: null,
    }
    const { formRef } = renderDynamicForm({
      props: {
        schema: createSchema(properties),
        defaultValues: { profile: values },
        linkageFunctions: {
          getProfileSchema: ({ formData }) => ({
            properties:
              formData.mode === 'next'
                ? {
                    text: { ...properties.text, default: 'fallback' },
                    nullable: { ...properties.nullable, default: 'fallback' },
                    enabled: { ...properties.enabled, default: true },
                    count: { ...properties.count, default: 10 },
                    tags: { ...properties.tags, default: ['fallback'] },
                    config: {
                      ...properties.config,
                      default: { theme: 'light' },
                    },
                    remark: {
                      type: 'string',
                      title: 'Remark',
                      default: 'New remark',
                    },
                  }
                : properties,
          }),
        },
      },
    })
    await refreshLinkage({ formRef })
    await setFieldValue({ formRef, name: 'mode', value: 'next' })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(formRef.current!.getValues().profile).toEqual({
        ...values,
        remark: 'New remark',
      }),
    )
  })

  it('用户编辑后重新刷新和切换 Schema，均不重新写入默认值', async () => {
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: createSchema({}),
        linkageFunctions: {
          getProfileSchema: ({ formData }) => ({
            properties: {
              remark: {
                type: 'string',
                title: 'Remark',
                default:
                  formData.mode === 'next' ? 'Next remark' : 'Initial remark',
              },
            },
          }),
        },
      },
    })
    await refreshLinkage({ formRef })
    const input = container.querySelector('input[name="profile.remark"]')!
    await waitFor(() => expect(input).toHaveValue('Initial remark'))
    fireEvent.change(input, { target: { value: 'User remark' } })
    await refreshLinkage({ formRef })
    expect(input).toHaveValue('User remark')
    await setFieldValue({ formRef, name: 'mode', value: 'next' })
    await refreshLinkage({ formRef })
    expect(input).toHaveValue('User remark')
    expect(formRef.current!.getValues().profile).toEqual({
      remark: 'User remark',
    })
  })

  it('折叠的展示组内新增字段仍应用默认值，展开后正确回显', async () => {
    const Section = ({
      children,
      collapsed,
      onCollapsedChange,
    }: DisplayComponentProps) => (
      <section>
        <button type="button" onClick={() => onCollapsedChange(!collapsed)}>
          {collapsed ? 'Expand' : 'Collapse'}
        </button>
        {children}
      </section>
    )
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: createSchema({}),
        displayComponents: { section: Section },
        linkageFunctions: {
          getProfileSchema: () => ({
            properties: {
              remark: {
                type: 'string',
                title: 'Remark',
                default: 'Collapsed remark',
              },
            },
            ui: {
              order: [
                {
                  id: 'group',
                  component: 'section',
                  props: { defaultCollapsed: true },
                  children: ['remark'],
                },
              ],
            },
          }),
        },
      },
    })
    await refreshLinkage({ formRef })
    const input = container.querySelector('input[name="profile.remark"]')!
    await waitFor(() => expect(input).toHaveValue('Collapsed remark'))
    expect(input).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Expand' }))
    expect(input).toBeVisible()
    expect(formRef.current!.getValues().profile).toEqual({
      remark: 'Collapsed remark',
    })
  })

  it('数组对象各行应用自身默认值，并保留另一行的编辑值', async () => {
    const row = createSchema({})
    const { container, formRef } = renderDynamicForm({
      props: {
        schema: {
          type: 'object',
          properties: {
            contacts: { type: 'array', title: 'Contacts', items: row },
          },
        },
        defaultValues: {
          contacts: [
            { mode: 'first' },
            { mode: 'second', profile: { remark: 'Edited second' } },
          ],
        },
        linkageFunctions: {
          getProfileSchema: ({ formData, context }) => {
            const index = context.arrayIndex!
            const contacts = formData.contacts as { mode: string }[]
            return {
              properties: {
                remark: {
                  type: 'string',
                  title: 'Remark',
                  default: `${contacts[index].mode} remark`,
                },
              },
            }
          },
        },
      },
    })
    await refreshLinkage({ formRef })
    await waitFor(() =>
      expect(
        container.querySelector('input[name="contacts.0.profile.remark"]'),
      ).toHaveValue('first remark'),
    )
    expect(
      container.querySelector('input[name="contacts.1.profile.remark"]'),
    ).toHaveValue('Edited second')
  })
})
