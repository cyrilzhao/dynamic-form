import type { UIOrderItem } from '../types/uiOrder'

/** 提取当前对象布局中真实字段顺序所需的配置。 */
export interface GetFieldOrderParams {
  properties?: Readonly<Record<string, unknown>>
  order?: readonly UIOrderItem[]
}

/**
 * 将 UI 排序配置转换为当前对象的真实字段名数组。
 *
 * 按声明顺序递归提取字段，忽略未知引用，重复引用保留首次出现的位置。
 * 展示容器不增加数据路径；未声明字段按 properties 原始顺序追加到末尾。
 * 不处理字段显隐，也不修改传入的配置。
 */
export const getFieldOrder = ({
  properties = {},
  order = [],
}: GetFieldOrderParams): string[] => {
  const remainingFields = new Set(Object.keys(properties))
  const fieldOrder: string[] = []

  const visit = (items: readonly UIOrderItem[]): void => {
    for (const item of items) {
      if (typeof item === 'string') {
        if (remainingFields.delete(item)) {
          fieldOrder.push(item)
        }
      } else if (item.children) {
        visit(item.children)
      }
    }
  }

  visit(order)

  return [...fieldOrder, ...remainingFields]
}
