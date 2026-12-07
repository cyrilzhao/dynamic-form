import { createContext, useContext } from 'react'
import type { DisplayComponentRegistry } from '../types/uiOrder'

const EMPTY_COMPONENTS: DisplayComponentRegistry = {}
const DisplayComponentsContext =
  createContext<DisplayComponentRegistry>(EMPTY_COMPONENTS)

/** 在表单树中共享展示组件，独立表单通过新的 Provider 隔离注册表。 */
export const DisplayComponentsProvider = DisplayComponentsContext.Provider

/** 获取当前表单作用域的展示组件。 */
// Context 与消费 Hook 保持同一模块，沿用项目的 Context 组织方式。
// eslint-disable-next-line react-refresh/only-export-components
export const useDisplayComponents = (): DisplayComponentRegistry =>
  useContext(DisplayComponentsContext)
