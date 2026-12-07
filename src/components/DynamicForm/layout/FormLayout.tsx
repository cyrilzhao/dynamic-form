import { Fragment, useEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { useFormContext, useFormState } from 'react-hook-form'
import { useDisplayComponents } from '../context/DisplayComponentsContext'
import type { UIOrderDisplayNode, UIOrderItem } from '../types/uiOrder'
import { getFieldOrder } from '../utils/getFieldOrder'

interface FormLayoutProps {
  order?: readonly UIOrderItem[]
  properties?: Readonly<Record<string, unknown>>
  fieldElements: ReadonlyMap<string, ReactNode>
  pathPrefix?: string
  columnsCount?: number
}

interface DisplayNodeProps {
  node: UIOrderDisplayNode
  fieldPaths: string[]
  children?: ReactNode
  columnsCount: number
}

/** 折叠只控制展示，始终保留子字段挂载；出现校验错误时展开容器。 */
const DisplayNode = ({
  node,
  fieldPaths,
  children,
  columnsCount,
}: DisplayNodeProps) => {
  const components = useDisplayComponents()
  const Component = Object.prototype.hasOwnProperty.call(
    components,
    node.component,
  )
    ? components[node.component]
    : undefined
  const { control, getFieldState } = useFormContext()
  const formState = useFormState({ control, name: fieldPaths })
  const { submitCount } = formState
  const errorCount = fieldPaths.filter(
    (path) => getFieldState(path, formState).error,
  ).length
  const [collapsed, setCollapsed] = useState(
    node.props?.defaultCollapsed === true,
  )

  useEffect(() => {
    if (errorCount > 0) {
      // 将 RHF 外部校验结果同步到布局状态，仅在错误数量或提交批次变化时执行。
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(false)
    }
  }, [errorCount, submitCount])

  const content = node.children ? (
    <div
      hidden={!!Component && collapsed}
      className="dynamic-form__display-fields"
      // hidden 的浏览器默认样式可能被 Grid 覆盖，因此折叠时显式设置 display。
      style={
        Component && collapsed
          ? { display: 'none' }
          : getGridStyle(columnsCount)
      }
    >
      {children}
    </div>
  ) : undefined

  return (
    <div
      className="dynamic-form__display"
      data-display-id={node.id}
      style={columnsCount > 1 ? { gridColumn: '1 / -1' } : undefined}
    >
      {Component ? (
        <Component
          {...node.props}
          nodeId={node.id}
          collapsed={collapsed}
          onCollapsedChange={setCollapsed}
          errorCount={errorCount}
        >
          {content}
        </Component>
      ) : (
        <>
          <div role="alert">
            Display component "{node.component}" not found.
          </div>
          {content}
        </>
      )}
    </div>
  )
}

const getGridStyle = (columnsCount: number): CSSProperties | undefined =>
  columnsCount > 1
    ? {
        display: 'grid',
        gridTemplateColumns: `repeat(${columnsCount}, 1fr)`,
        gap: '0 16px',
      }
    : undefined

/** 按原始布局组织有效字段元素，视觉分组不创建新的字段作用域。 */
export const FormLayout = ({
  order = [],
  properties,
  fieldElements,
  pathPrefix = '',
  columnsCount = 1,
}: FormLayoutProps) => {
  const fieldOrder = getFieldOrder({ order, properties })
  const remainingFields = new Set(fieldOrder)

  const renderItems = (
    items: readonly UIOrderItem[],
  ): { content: ReactNode; fields: string[] } => {
    const fields: string[] = []
    const content = items.map((item) => {
      if (typeof item === 'string') {
        if (!remainingFields.delete(item)) {
          return null
        }
        fields.push(item)
        return (
          <Fragment key={`field:${item}`}>{fieldElements.get(item)}</Fragment>
        )
      }

      // 先递归认领字段，再处理任何展示状态，隐藏字段不会被追加到末尾。
      const children = renderItems(item.children || [])
      fields.push(...children.fields)
      const fieldPaths = children.fields.map((field) =>
        pathPrefix ? `${pathPrefix}.${field}` : field,
      )
      return (
        <DisplayNode
          key={`display:${item.id}`}
          node={item}
          fieldPaths={fieldPaths}
          columnsCount={columnsCount}
        >
          {children.content}
        </DisplayNode>
      )
    })
    return { content, fields }
  }

  const { content } = renderItems(order)
  return (
    <>
      {content}
      {[...remainingFields].map((field) => (
        <Fragment key={`field:${field}`}>{fieldElements.get(field)}</Fragment>
      ))}
    </>
  )
}
