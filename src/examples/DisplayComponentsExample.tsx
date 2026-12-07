import { useState } from 'react'
import { Button, Callout, Card, Tag } from '@blueprintjs/core'
import {
  DynamicForm,
  type DisplayComponentProps,
  type DisplayComponentRegistry,
  type ExtendedJSONSchema,
} from '@/components/DynamicForm'

interface NoticeProps {
  title: string
  message: string
}

/** 独立提示只接收展示参数，无需注册字段或维护表单值。 */
const Notice = ({ title, message }: NoticeProps) => (
  <Callout title={title} intent="primary" style={{ marginBottom: 16 }}>
    {message}
  </Callout>
)

interface SectionProps extends DisplayComponentProps {
  title: string
}

/** 折叠状态由表单管理；始终渲染 children，以保留字段挂载与校验。 */
const Section = ({
  nodeId,
  title,
  children,
  collapsed,
  onCollapsedChange,
  errorCount,
}: SectionProps) => (
  <section aria-labelledby={`${nodeId}-title`} style={{ marginBottom: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <h3 id={`${nodeId}-title`} style={{ flex: 1 }}>
        {title}
      </h3>
      {errorCount > 0 && <Tag intent="danger">{errorCount} field errors</Tag>}
      <Button
        type="button"
        minimal
        icon={collapsed ? 'chevron-right' : 'chevron-down'}
        aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`}
        aria-expanded={!collapsed}
        onClick={() => onCollapsedChange(!collapsed)}
      >
        {collapsed ? 'Expand' : 'Collapse'}
      </Button>
    </div>
    {children}
  </section>
)

// 展示组件单独注册，不放入输入控件的 widgets 中；注册表保持稳定。
const displayComponents: DisplayComponentRegistry = {
  notice: Notice,
  section: Section,
}

const schema: ExtendedJSONSchema = {
  type: 'object',
  properties: {
    username: {
      type: 'string',
      title: 'Username',
      default: 'alice',
      minLength: 2,
    },
    email: {
      type: 'string',
      title: 'Email',
      format: 'email',
      ui: { placeholder: 'alice@example.com' },
    },
    isBusiness: {
      type: 'boolean',
      title: 'Business Account',
      default: false,
    },
    company: {
      type: 'string',
      title: 'Company',
      ui: {
        linkages: [
          {
            type: 'visibility',
            dependencies: ['#/properties/isBusiness'],
            when: { field: 'isBusiness', operator: '==', value: true },
            fulfill: { state: { visible: true } },
            otherwise: { state: { visible: false } },
          },
        ],
      },
    },
    preferences: {
      type: 'object',
      title: 'Preferences',
      properties: {
        language: { type: 'string', title: 'Language', default: 'English' },
        timezone: { type: 'string', title: 'Time Zone', default: 'UTC' },
      },
      // 真实对象使用自己的字段作用域，并继承外层 displayComponents。
      ui: {
        order: [
          {
            id: 'preferences-group',
            component: 'section',
            props: { title: 'Preferences' },
            children: ['timezone', 'language'],
          },
        ],
      },
    },
    // 故意不写入根 order，演示追加到所有展示节点之后。
    remark: { type: 'string', title: 'Remark', ui: { widget: 'textarea' } },
  },
  required: ['username', 'email'],
  ui: {
    order: [
      {
        id: 'account-notice',
        component: 'notice',
        props: {
          title: 'Before you start',
          message:
            'Open Account to edit your email, or submit now to reveal the required field automatically.',
        },
      },
      {
        id: 'account-group',
        component: 'section',
        props: { title: 'Account', defaultCollapsed: true },
        children: ['username', 'email'],
      },
      {
        id: 'business-group',
        component: 'section',
        props: { title: 'Business Details' },
        children: [
          {
            id: 'business-notice',
            component: 'notice',
            props: {
              title: 'Company information',
              message:
                'Enable Business Account to show the company field. This notice stays visible when the field is hidden.',
            },
          },
          'isBusiness',
          'company',
        ],
      },
      'preferences',
    ],
  },
}

/** 演示展示组件注册、视觉分组与真实数据结构之间的关系。 */
export const DisplayComponentsExample = () => {
  const [submittedData, setSubmittedData] = useState<Record<
    string,
    unknown
  > | null>(null)

  return (
    <div style={{ maxWidth: 960, margin: '20px auto' }}>
      <Card>
        <h2>Display Components</h2>
        <p>
          Try collapsing a section, toggling Business Account, and submitting
          with an empty email. Remark appears after the configured layout.
        </p>
        <DynamicForm
          schema={schema}
          displayComponents={displayComponents}
          columnsCount={2}
          onSubmit={setSubmittedData}
        />
      </Card>
      <Card style={{ marginTop: 20 }}>
        <h3>Submitted Data</h3>
        <p>Sections and notices do not add keys to the submitted data.</p>
        {submittedData ? (
          <pre style={{ overflow: 'auto' }}>
            {JSON.stringify(submittedData, null, 2)}
          </pre>
        ) : (
          <p>Complete the required fields and submit to inspect the result.</p>
        )}
      </Card>
      <Card style={{ marginTop: 20 }}>
        <h3>Schema</h3>
        <pre style={{ maxHeight: 400, overflow: 'auto' }}>
          {JSON.stringify(schema, null, 2)}
        </pre>
      </Card>
    </div>
  )
}
