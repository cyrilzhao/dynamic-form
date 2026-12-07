import type { UIOrderItem } from '../types/uiOrder'

interface UpdateFieldOrderParams {
  order: readonly UIOrderItem[]
  fieldName: string
  newFieldName?: string
}

/** 重命名或删除当前对象布局中的字段引用，保留展示节点及其参数。 */
export const updateFieldOrder = ({
  order,
  fieldName,
  newFieldName,
}: UpdateFieldOrderParams): UIOrderItem[] =>
  order.flatMap((item): UIOrderItem[] => {
    if (typeof item === 'string') {
      return item !== fieldName ? [item] : newFieldName ? [newFieldName] : []
    }
    return [
      item.children
        ? {
            ...item,
            children: updateFieldOrder({
              order: item.children,
              fieldName,
              newFieldName,
            }),
          }
        : item,
    ]
  })
