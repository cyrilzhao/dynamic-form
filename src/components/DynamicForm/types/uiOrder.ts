import type { ElementType, ReactNode } from 'react'

/** 纯展示节点，通过组件注册名称渲染；子项共享当前对象的字段作用域。 */
export interface UIOrderDisplayNode {
  id: string
  component: string
  props?: Readonly<Record<string, unknown>>
  children?: readonly UIOrderItem[]
}

/** 布局项：真实字段名或不拥有表单值的展示节点。 */
export type UIOrderItem = string | UIOrderDisplayNode

/** 展示组件的运行时属性，由框架注入并优先于静态 props。 */
export interface DisplayComponentProps {
  nodeId: string
  children?: ReactNode
  collapsed: boolean
  onCollapsedChange: (collapsed: boolean) => void
  errorCount: number
}

/** 允许不同展示组件声明各自的静态参数类型。 */
export type DisplayComponentRegistry = Record<string, ElementType>
