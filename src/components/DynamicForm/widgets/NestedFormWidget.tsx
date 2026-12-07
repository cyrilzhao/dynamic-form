import { forwardRef, useEffect, useRef, useCallback, useMemo } from 'react'
import { useFormContext } from 'react-hook-form'
import { Card } from '@blueprintjs/core'
import { cloneDeep, isPlainObject } from 'lodash'
import { DynamicForm } from '../DynamicForm'
import type { NestedFormWidgetProps } from '../types'
import type { ExtendedJSONSchema } from '../types/schema'
import { useNestedSchemaRegistry } from '../context/NestedSchemaContext'
import { usePathPrefix, joinPath } from '../context/PathPrefixContext'
import { extractSchemaDefaults } from '../utils/extractSchemaDefaults'
import { wrapPrimitiveArrays } from '../utils/arrayTransformer'

export type { NestedFormWidgetProps } from '../types'

export const NestedFormWidget = forwardRef<
  HTMLDivElement,
  NestedFormWidgetProps
>(
  (
    { name, schema, disabled, readonly, layout, labelWidth, noCard = false },
    ref,
  ) => {
    // 获取外层表单的 context，用于在动态 schema 变化时设置默认值
    const parentFormContext = useFormContext()

    // 获取父级路径前缀
    const parentPathPrefix = usePathPrefix()
    // ✅ 使用 useMemo 缓存完整路径，避免每次渲染都创建新字符串
    const fullPath = useMemo(
      () => joinPath(parentPathPrefix, name),
      [parentPathPrefix, name],
    )

    // 获取嵌套 schema 注册表
    const nestedSchemaRegistry = useNestedSchemaRegistry()

    // 注册当前 schema 到 Context（当 schema 变化时更新）
    useEffect(() => {
      nestedSchemaRegistry.register(fullPath, schema)

      return () => {
        nestedSchemaRegistry.unregister(fullPath)
      }
    }, [fullPath, schema, nestedSchemaRegistry])

    // 保存上一次的 schema 引用，用于检测变化
    const prevSchemaRef = useRef<ExtendedJSONSchema>(schema)

    // 当 schema 变化时，提取并应用新 schema 的默认值
    // 这解决了动态加载 schema（如 schema 联动）后，新 schema 中的 default 值未被应用的问题
    useEffect(() => {
      // 只在 schema 真正变化时处理（不是初始化）
      if (schema === prevSchemaRef.current) {
        return
      }

      prevSchemaRef.current = schema

      // 提取新 schema 的默认值
      const newDefaults = wrapPrimitiveArrays(
        extractSchemaDefaults(schema),
        schema,
      )

      // 如果没有默认值，不需要更新
      if (Object.keys(newDefaults).length === 0) {
        return
      }

      const applyMissingDefaults = (
        defaults: Record<string, unknown>,
        prefix: string,
      ): void => {
        Object.entries(defaults).forEach(([key, value]) => {
          const path = `${prefix}.${key}`
          const currentValue: unknown = parentFormContext.getValues(path)
          if (
            isPlainObject(value) &&
            (currentValue === undefined || isPlainObject(currentValue)) &&
            Object.keys(value as object).length > 0
          ) {
            applyMissingDefaults(value as Record<string, unknown>, path)
          } else if (currentValue === undefined) {
            // Controller 注册可能产生 undefined。逐叶子路径写入默认值，
            // 同步已挂载控件，同时保留 null、空字符串、false、0 和已有数组。
            parentFormContext.setValue(path, cloneDeep(value), {
              shouldValidate: false,
              shouldDirty: false,
            })
          }
        })
      }
      applyMissingDefaults(newDefaults, fullPath)
    }, [schema, fullPath, parentFormContext])

    // ✅ 使用 useCallback 缓存 onSubmit 函数，避免每次渲染都创建新函数
    const handleSubmit = useCallback(() => {}, [])

    if (!schema || (!schema.properties && !schema.ui?.order?.length)) {
      return null
    }

    // 内部表单内容
    const formContent = (
      <DynamicForm
        schema={schema}
        disabled={disabled}
        readonly={readonly}
        layout={layout}
        labelWidth={labelWidth}
        columnsCount={schema.ui?.columnsCount}
        showSubmitButton={false}
        renderAsForm={false}
        onSubmit={handleSubmit}
        pathPrefix={fullPath}
        asNestedForm={true}
      />
    )

    // 检查是否使用 flattenPath（路径透明化）
    const useFlattenPath = schema.ui?.flattenPath

    // 根据 flattenPath 或 noCard 决定渲染方式
    if (useFlattenPath || noCard) {
      // 透明容器：无 Card、无 padding、无标题
      return (
        <div ref={ref} className="nested-form-widget--flatten" data-name={name}>
          {formContent}
        </div>
      )
    }

    // 标准容器：有 Card、有 padding、有标题
    return (
      <Card
        ref={ref}
        className="nested-form-widget"
        data-name={name}
        elevation={1}
        style={{ padding: '15px' }}
      >
        {formContent}
      </Card>
    )
  },
)

NestedFormWidget.displayName = 'NestedFormWidget'
