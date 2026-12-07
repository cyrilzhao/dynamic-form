import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useImperativeHandle,
  forwardRef,
  useMemo,
} from 'react'
import { cloneDeep, get } from 'lodash'
import type {
  SchemaBuilderProps,
  SchemaBuilderContextType,
  SchemaNode,
  SchemaNodeType,
  SchemaBuilderRef,
} from './types'
import type { ExtendedJSONSchema } from '../DynamicForm/types/schema'
import { updateFieldOrder } from '../DynamicForm/utils/updateFieldOrder'
import { SchemaTree } from './components/SchemaTree/SchemaTree'
import { PropertyEditor } from './components/PropertyEditor/PropertyEditor'
import {
  Button,
  ButtonGroup,
  Divider,
  Tabs,
  Tab,
  Dialog,
  DialogBody,
  DialogFooter,
  Callout,
} from '@blueprintjs/core'
import { DynamicForm } from '../DynamicForm'
import {
  uploadInputWidgetDefinition,
  uploadListInputWidgetDefinition,
  selectionWidgetDefinitions,
  basicWidgetDefinitions,
} from '../DynamicForm/widgets'
import {
  getWidgetContractSchemaAtPath,
  isWidgetArrayItemsContractPath,
  isWidgetValueSchemaDescendantPath,
  isWidgetValueSchemaOwnerPath,
} from './utils/widgetSchema'
import { CodeMirrorView } from '../CodeEditor'
import { isExtendedJSONSchema } from './utils/validateExtendedJSONSchema'
import {
  defaultSchema,
  ensureHasFirstLevelNode,
  generateRandomKey,
  parseJsonPointer,
  validatePath,
  normalizeSchemaNumericValues,
} from './utils/schemaBuilderUtils'
import './SchemaBuilder.scss'

type BuilderViewMode = 'edit' | 'preview'

// Context 与消费 Hook 必须和 SchemaBuilder 保持同一模块，避免循环依赖。
// eslint-disable-next-line react-refresh/only-export-components
export const SchemaBuilderContext = createContext<
  SchemaBuilderContextType | undefined
>(undefined)

// eslint-disable-next-line react-refresh/only-export-components
export const useSchemaBuilder = () => {
  const context = useContext(SchemaBuilderContext)
  if (!context) {
    throw new Error(
      'useSchemaBuilder must be used within a SchemaBuilderProvider',
    )
  }
  return context
}

export const SchemaBuilder = forwardRef<SchemaBuilderRef, SchemaBuilderProps>(
  (
    {
      defaultValue,
      onChange,
      initialSelectedPath,
      hideTree = false,
      previewMode = 'both',
      className,
      style,
      options,
      widgetDefinitions = [],
      displayComponents,
    },
    ref,
  ) => {
    const hidden = options?.hidden ?? {}
    const readonly = options?.readonly ?? {}
    const isReadonly = readonly.all === true || readonly.schema === true
    const resolvedWidgetDefinitions = useMemo(
      () => [
        ...basicWidgetDefinitions,
        ...selectionWidgetDefinitions,
        uploadInputWidgetDefinition,
        uploadListInputWidgetDefinition,
        ...widgetDefinitions.filter(
          (definition) =>
            !selectionWidgetDefinitions.some(
              (builtinDefinition) => builtinDefinition.name === definition.name,
            ) &&
            !basicWidgetDefinitions.some(
              (builtinDefinition) => builtinDefinition.name === definition.name,
            ) &&
            definition.name !== uploadInputWidgetDefinition.name &&
            definition.name !== uploadListInputWidgetDefinition.name,
        ),
      ],
      [widgetDefinitions],
    )
    // 初始化时确保至少有一个一级节点
    const getInitialSchema = () => {
      const initialSchema = normalizeSchemaNumericValues(
        defaultValue || defaultSchema,
      )
      if (options?.rootType) {
        const nextSchema = { ...initialSchema, type: options.rootType }
        if (options.rootType === 'array' && !nextSchema.items) {
          nextSchema.items = { type: 'string', title: 'Item' }
        }
        return nextSchema
      }
      return ensureHasFirstLevelNode(initialSchema)
    }

    // 获取第一个一级节点的路径
    const getFirstLevelNodePath = (schema: ExtendedJSONSchema): string[] => {
      if (schema.properties && Object.keys(schema.properties).length > 0) {
        const firstKey = Object.keys(schema.properties)[0]
        return ['properties', firstKey]
      }
      return []
    }

    // 获取初始选中路径
    const getInitialSelectedPath = useCallback(
      (schema: ExtendedJSONSchema): string[] => {
        if (!initialSelectedPath) {
          return getFirstLevelNodePath(schema)
        }

        // 支持 JSON Pointer 格式
        const pathArray =
          typeof initialSelectedPath === 'string'
            ? parseJsonPointer(initialSelectedPath)
            : initialSelectedPath

        // 验证路径是否有效
        if (pathArray.length > 0 && validatePath(schema, pathArray)) {
          return pathArray
        }

        // 如果路径无效，回退到第一个一级节点
        console.warn('Invalid initialSelectedPath, falling back to first node')
        return getFirstLevelNodePath(schema)
      },
      [initialSelectedPath],
    )

    const initialSchema = getInitialSchema()
    const initialSchemaRef = useRef(initialSchema)
    const [schema, setSchema] = useState<ExtendedJSONSchema>(initialSchema)
    const [selectedPath, setSelectedPath] = useState<string[]>(
      getInitialSelectedPath(initialSchema),
    )
    const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>(
      { '': true },
    )
    const [previewData, setPreviewData] = useState({})
    const [previewTab, setPreviewTab] = useState<'form' | 'json'>('form')
    const [builderViewMode, setBuilderViewMode] =
      useState<BuilderViewMode>('edit')
    const [isImportDialogOpen, setIsImportDialogOpen] = useState(false)
    const [importText, setImportText] = useState('')
    const [importError, setImportError] = useState<string | null>(null)

    // Resizable sidebar state
    const [leftPanelWidth, setLeftPanelWidth] = useState(300)
    const isResizingRef = useRef(false)
    const activeViewMode: BuilderViewMode =
      previewMode === 'none' || hidden.preview ? 'edit' : builderViewMode
    const previewColumnsCount =
      typeof schema.ui?.columnsCount === 'number' && schema.ui.columnsCount > 1
        ? schema.ui.columnsCount
        : undefined

    // 暴露 ref 方法
    useImperativeHandle(
      ref,
      () => ({
        setSchema: (newSchema: ExtendedJSONSchema) => {
          const schemaToSet = options?.rootType
            ? { ...newSchema, type: options.rootType }
            : ensureHasFirstLevelNode(newSchema)
          const normalizedSchema = normalizeSchemaNumericValues(schemaToSet)
          setSchema(normalizedSchema)
          // 保持当前选中路径，如果路径无效则选中第一个节点
          if (!validatePath(normalizedSchema, selectedPath)) {
            setSelectedPath(getFirstLevelNodePath(normalizedSchema))
          }
        },
        getSchema: () => schema,
        reset: () => {
          const schemaToSet = options?.rootType
            ? { ...initialSchemaRef.current, type: options.rootType }
            : ensureHasFirstLevelNode(initialSchemaRef.current)
          setSchema(normalizeSchemaNumericValues(schemaToSet))
          setSelectedPath(getInitialSelectedPath(schemaToSet))
          setExpandedPaths({ '': true })
          setPreviewData({})
        },
      }),
      [schema, selectedPath, getInitialSelectedPath, options?.rootType],
    )

    // Resize handler
    useEffect(() => {
      const handleMouseMove = (e: MouseEvent) => {
        if (isResizingRef.current) {
          // Calculate new width relative to container if possible,
          // but here we can just update based on mouse position if we assume sidebar is on the left
          // A simpler approach for absolute width:
          // We need the offset of the container.
          // Let's rely on movementX? No, that accumulates errors.
          // We can track the initial mouse X and initial width.
          // But React state updates might be slow for drag.
          // Let's use requestAnimationFrame if needed, but for simple resize state update is usually fine.

          // Actually, since the component might be anywhere on screen, we need clientX relative to the sidebar start.
          // But we don't have ref to container easily here without adding more refs.
          // Let's assume standard behavior:
          // New Width = Current Width + Movement
          const movementX = Number.isFinite(e.movementX) ? e.movementX : 0
          setLeftPanelWidth((prev) =>
            Math.max(200, Math.min(600, prev + movementX)),
          )
        }
      }

      const handleMouseUp = () => {
        isResizingRef.current = false
        document.body.style.cursor = 'default'
        document.body.style.userSelect = 'auto'
      }

      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)

      return () => {
        document.removeEventListener('mousemove', handleMouseMove)
        document.removeEventListener('mouseup', handleMouseUp)
      }
    }, [])

    const startResizing = (e: React.MouseEvent) => {
      isResizingRef.current = true
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none' // Prevent text selection
      e.preventDefault()
    }

    const commitFocusedFieldBeforeViewChange = () => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    }

    const handleViewModeChange = (nextViewMode: BuilderViewMode) => {
      commitFocusedFieldBeforeViewChange()
      setBuilderViewMode(nextViewMode)
    }

    const handleImportSchema = () => {
      try {
        const parsed: unknown = JSON.parse(importText)
        if (!isExtendedJSONSchema(parsed)) {
          throw new Error('Invalid schema')
        }
        const schemaToSet = normalizeSchemaNumericValues(
          ensureHasFirstLevelNode(parsed),
        )
        setSchema(schemaToSet)
        setSelectedPath(getFirstLevelNodePath(schemaToSet))
        setExpandedPaths({ '': true })
        onChange?.(schemaToSet)
        setImportError(null)
        setIsImportDialogOpen(false)
      } catch {
        setImportError('Invalid ExtendedJSONSchema')
      }
    }

    const handleToggleExpand = useCallback(
      (path: string[], expanded: boolean) => {
        const pathStr = path.join('.')
        setExpandedPaths((prev) => ({ ...prev, [pathStr]: expanded }))
      },
      [],
    )

    const handleUpdate = useCallback(
      (path: string[], updates: Partial<SchemaNode>, newKey?: string) => {
        if (isReadonly) {
          return
        }
        setSchema((prevSchema) => {
          const nextSchema = cloneDeep(prevSchema)
          const targetPath = path.length === 0 ? [] : path

          // Get the current node at the path
          const currentNode =
            path.length === 0 ? nextSchema : get(nextSchema, targetPath)

          if (!currentNode) {
            return prevSchema
          }

          const widgetContractSchema = getWidgetContractSchemaAtPath({
            schema: prevSchema,
            path,
            widgetDefinitions: resolvedWidgetDefinitions,
          })
          const isWidgetArrayItemsContract = isWidgetArrayItemsContractPath({
            schema: prevSchema,
            path,
            widgetDefinitions: resolvedWidgetDefinitions,
          })
          const isWidgetValueSchemaDescendant =
            isWidgetValueSchemaDescendantPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            })
          if (isWidgetArrayItemsContract || isWidgetValueSchemaDescendant) {
            return prevSchema
          }
          if (
            widgetContractSchema &&
            (newKey !== undefined ||
              (updates.type !== undefined &&
                updates.type !== widgetContractSchema.type))
          ) {
            return prevSchema
          }

          // Apply updates - 对于值为 undefined 的属性，需要删除而不是赋值
          Object.keys(updates).forEach((key) => {
            const value = updates[key as keyof typeof updates]
            if (value === undefined) {
              delete currentNode[key]
            } else {
              currentNode[key] = value
            }
          })

          // 根据节点类型维护互斥的子结构，避免类型切换后残留无效子节点。
          if (updates.type === 'array') {
            delete currentNode.properties
            delete currentNode.required

            if (!currentNode.items) {
              const newSubFieldKey = generateRandomKey({})

              currentNode.items = {
                type: 'object',
                title: 'Items',
                properties: {
                  [newSubFieldKey]: {
                    type: 'string',
                    title: 'New Field',
                  },
                },
              }
            }
          } else if (updates.type === 'object') {
            delete currentNode.items

            if (!currentNode.properties) {
              const newSubFieldKey = generateRandomKey({})

              currentNode.properties = {
                [newSubFieldKey]: {
                  type: 'string',
                  title: 'New Field',
                },
              }
            }
          } else if (updates.type) {
            delete currentNode.items
            delete currentNode.properties
            delete currentNode.required
          }

          // Auto-expand logic
          if (updates.type === 'array' || updates.type === 'object') {
            const pathStr = path.join('.')
            setExpandedPaths((prev) => {
              const next = { ...prev, [pathStr]: true }
              if (updates.type === 'array') {
                // Expand items as well if requested "expand new items child field"
                // Path to items is path + ['items']
                const itemsPathStr = [...path, 'items'].join('.')
                next[itemsPathStr] = true
              }
              return next
            })
          }

          // Handle key renaming if newKey is provided and it's different from the last part of the path
          if (newKey && path.length > 0) {
            const parentPath = path.slice(0, -1)
            const oldKey = path[path.length - 1]

            // Only rename if it's property of an object (inside properties)
            if (
              parentPath[parentPath.length - 1] === 'properties' &&
              oldKey !== newKey
            ) {
              const parentNode = get(nextSchema, parentPath)
              if (parentNode) {
                // Check if new key already exists to avoid overwrite
                if (parentNode[newKey]) {
                  console.warn(`Key "${newKey}" already exists.`)
                  return prevSchema
                }

                // Rebuild properties object to maintain order
                const keys = Object.keys(parentNode)
                const newProperties: Record<string, any> = {}

                keys.forEach((key) => {
                  if (key === oldKey) {
                    newProperties[newKey] = parentNode[oldKey]
                  } else {
                    newProperties[key] = parentNode[key]
                  }
                })

                // Replace all keys
                Object.keys(parentNode).forEach((key) => delete parentNode[key])
                Object.assign(parentNode, newProperties)

                const ownerPath = parentPath.slice(0, -1)
                const owner: ExtendedJSONSchema = ownerPath.length
                  ? get(nextSchema, ownerPath)
                  : nextSchema
                if (owner.ui?.order) {
                  owner.ui.order = updateFieldOrder({
                    order: owner.ui.order,
                    fieldName: oldKey,
                    newFieldName: newKey,
                  })
                }

                // Update selected path to reflect the new key
                const newPath = [...parentPath, newKey]
                setSelectedPath(newPath)

                // Update expanded paths if needed (rename keys in expandedPaths map)
                const oldPathPrefix = path.join('.') + '.'
                const newPathPrefix = newPath.join('.') + '.'

                setExpandedPaths((prev) => {
                  const next: Record<string, boolean> = {}
                  Object.keys(prev).forEach((key) => {
                    if (key === path.join('.')) {
                      next[newPath.join('.')] = prev[key]
                    } else if (key.startsWith(oldPathPrefix)) {
                      const suffix = key.substring(oldPathPrefix.length)
                      next[newPathPrefix + suffix] = prev[key]
                    } else {
                      next[key] = prev[key]
                    }
                  })
                  return next
                })
              }
            }
          }

          const normalizedSchema = normalizeSchemaNumericValues(nextSchema)
          onChange?.(normalizedSchema)
          return normalizedSchema
        })
      },
      [isReadonly, onChange, resolvedWidgetDefinitions],
    )

    const handleAddChild = useCallback(
      (path: string[], type: SchemaNodeType) => {
        setSchema((prevSchema) => {
          if (
            isWidgetArrayItemsContractPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            }) ||
            isWidgetValueSchemaOwnerPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            }) ||
            isWidgetValueSchemaDescendantPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            })
          ) {
            return prevSchema
          }

          const nextSchema = cloneDeep(prevSchema)
          const targetNode =
            path.length === 0 ? nextSchema : get(nextSchema, path)

          if (!targetNode) {
            return prevSchema
          }

          if (targetNode.type === 'object') {
            if (!targetNode.properties) {
              targetNode.properties = {}
            }

            const newKey = generateRandomKey(targetNode.properties)

            const newNode: any = {
              type: type,
              title: `New Field`,
            }

            // If explicitly adding object/array (though UI defaults to string), set defaults
            if (type === 'object') {
              newNode.properties = {}
            } else if (type === 'array') {
              newNode.items = {
                type: 'string',
                title: 'Item',
              }
            }

            targetNode.properties[newKey] = newNode

            // Auto expand parent to show new child
            const pathStr = path.join('.')
            setExpandedPaths((prev) => ({ ...prev, [pathStr]: true }))
          } else if (targetNode.type === 'array') {
            // Ensure items exists
            if (!targetNode.items) {
              targetNode.items = {
                type: type,
                title: 'Item',
              }
            }
            // Expand array
            const pathStr = path.join('.')
            setExpandedPaths((prev) => ({ ...prev, [pathStr]: true }))
          }

          onChange?.(nextSchema)
          return nextSchema
        })
      },
      [onChange, resolvedWidgetDefinitions],
    )

    const handleAddSibling = useCallback(
      (path: string[], type: SchemaNodeType) => {
        if (path.length === 0) {
          return
        }

        setSchema((prevSchema) => {
          if (
            isWidgetArrayItemsContractPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            }) ||
            isWidgetValueSchemaDescendantPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            })
          ) {
            return prevSchema
          }

          const nextSchema = cloneDeep(prevSchema)

          if (path.length >= 2 && path[path.length - 2] === 'properties') {
            const propertiesPath = path.slice(0, -1)
            const propertiesNode = get(nextSchema, propertiesPath)
            const currentKey = path[path.length - 1]

            if (propertiesNode) {
              const newKey = generateRandomKey(propertiesNode)
              const newNode: any = {
                type: type,
                title: `New Field`,
              }

              if (type === 'object') {
                newNode.properties = {}
              } else if (type === 'array') {
                newNode.items = { type: 'string', title: 'Item' }
              }

              // 在当前节点后插入
              const keys = Object.keys(propertiesNode)
              const currentIndex = keys.indexOf(currentKey)
              const newProperties: Record<string, any> = {}

              keys.forEach((key, index) => {
                newProperties[key] = propertiesNode[key]
                if (index === currentIndex) {
                  newProperties[newKey] = newNode
                }
              })

              // 替换整个 properties 对象以保持顺序
              Object.keys(propertiesNode).forEach(
                (key) => delete propertiesNode[key],
              )
              Object.assign(propertiesNode, newProperties)
            }
          }

          onChange?.(nextSchema)
          return nextSchema
        })
      },
      [onChange, resolvedWidgetDefinitions],
    )

    const handleDelete = useCallback(
      (path: string[]) => {
        if (path.length === 0) {
          return
        }
        if (
          getWidgetContractSchemaAtPath({
            schema,
            path,
            widgetDefinitions: resolvedWidgetDefinitions,
          }) ||
          isWidgetArrayItemsContractPath({
            schema,
            path,
            widgetDefinitions: resolvedWidgetDefinitions,
          }) ||
          isWidgetValueSchemaDescendantPath({
            schema,
            path,
            widgetDefinitions: resolvedWidgetDefinitions,
          })
        ) {
          return
        }

        setSchema((prevSchema) => {
          const nextSchema = cloneDeep(prevSchema)
          const parentPath = path.slice(0, -1)
          const keyToDelete = path[path.length - 1]

          const parentNode =
            path.length === 1 ? nextSchema : get(nextSchema, parentPath)

          if (parentNode) {
            if (Array.isArray(parentNode)) {
              // Should not happen in standard schema structure for properties
            } else {
              if (parentPath[parentPath.length - 1] === 'properties') {
                delete parentNode[keyToDelete]
                const ownerPath = parentPath.slice(0, -1)
                const owner: ExtendedJSONSchema = ownerPath.length
                  ? get(nextSchema, ownerPath)
                  : nextSchema
                if (owner.ui?.order) {
                  owner.ui.order = updateFieldOrder({
                    order: owner.ui.order,
                    fieldName: keyToDelete,
                  })
                }
              } else if (keyToDelete === 'items') {
                delete parentNode.items
              }
            }
          }

          onChange?.(nextSchema)
          return nextSchema
        })

        setTimeout(() => {
          setSchema((currentSchema) => {
            const newPath = getFirstLevelNodePath(currentSchema)
            setSelectedPath(newPath)
            return currentSchema
          })
        }, 0)
      },
      [onChange, resolvedWidgetDefinitions, schema],
    )

    const handleMoveUp = useCallback(
      (path: string[]) => {
        if (path.length < 2 || path[path.length - 2] !== 'properties') {
          return
        }

        setSchema((prevSchema) => {
          if (
            isWidgetArrayItemsContractPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            }) ||
            isWidgetValueSchemaDescendantPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            })
          ) {
            return prevSchema
          }

          const nextSchema = cloneDeep(prevSchema)
          const propertiesPath = path.slice(0, -1)
          const propertiesNode = get(nextSchema, propertiesPath)
          const currentKey = path[path.length - 1]

          if (propertiesNode) {
            const keys = Object.keys(propertiesNode)
            const currentIndex = keys.indexOf(currentKey)

            if (currentIndex > 0) {
              const newProperties: Record<string, any> = {}
              keys.forEach((key, index) => {
                if (index === currentIndex - 1) {
                  newProperties[currentKey] = propertiesNode[currentKey]
                  newProperties[key] = propertiesNode[key]
                } else if (index !== currentIndex) {
                  newProperties[key] = propertiesNode[key]
                }
              })

              Object.keys(propertiesNode).forEach(
                (key) => delete propertiesNode[key],
              )
              Object.assign(propertiesNode, newProperties)
            }
          }

          onChange?.(nextSchema)
          return nextSchema
        })
      },
      [onChange, resolvedWidgetDefinitions],
    )

    const handleMoveDown = useCallback(
      (path: string[]) => {
        if (path.length < 2 || path[path.length - 2] !== 'properties') {
          return
        }

        setSchema((prevSchema) => {
          if (
            isWidgetArrayItemsContractPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            }) ||
            isWidgetValueSchemaDescendantPath({
              schema: prevSchema,
              path,
              widgetDefinitions: resolvedWidgetDefinitions,
            })
          ) {
            return prevSchema
          }

          const nextSchema = cloneDeep(prevSchema)
          const propertiesPath = path.slice(0, -1)
          const propertiesNode = get(nextSchema, propertiesPath)
          const currentKey = path[path.length - 1]

          if (propertiesNode) {
            const keys = Object.keys(propertiesNode)
            const currentIndex = keys.indexOf(currentKey)

            if (currentIndex < keys.length - 1) {
              const newProperties: Record<string, any> = {}
              keys.forEach((key, index) => {
                if (index === currentIndex) {
                  newProperties[keys[currentIndex + 1]] =
                    propertiesNode[keys[currentIndex + 1]]
                  newProperties[currentKey] = propertiesNode[currentKey]
                } else if (index !== currentIndex + 1) {
                  newProperties[key] = propertiesNode[key]
                }
              })

              Object.keys(propertiesNode).forEach(
                (key) => delete propertiesNode[key],
              )
              Object.assign(propertiesNode, newProperties)
            }
          }

          onChange?.(nextSchema)
          return nextSchema
        })
      },
      [onChange, resolvedWidgetDefinitions],
    )

    const handleAddChildWithAccess = (
      ...args: Parameters<typeof handleAddChild>
    ) => {
      if (!isReadonly && !readonly.addFieldActions) {
        handleAddChild(...args)
      }
    }
    const handleAddSiblingWithAccess = (
      ...args: Parameters<typeof handleAddSibling>
    ) => {
      if (!isReadonly && !readonly.addFieldActions) {
        handleAddSibling(...args)
      }
    }
    const handleDeleteWithAccess = (
      ...args: Parameters<typeof handleDelete>
    ) => {
      if (!isReadonly && !readonly.deleteFieldActions) {
        handleDelete(...args)
      }
    }
    const handleMoveUpWithAccess = (
      ...args: Parameters<typeof handleMoveUp>
    ) => {
      if (!isReadonly && !readonly.reorderFieldActions) {
        handleMoveUp(...args)
      }
    }
    const handleMoveDownWithAccess = (
      ...args: Parameters<typeof handleMoveDown>
    ) => {
      if (!isReadonly && !readonly.reorderFieldActions) {
        handleMoveDown(...args)
      }
    }

    const renderPreviewPanel = () => {
      if (previewMode === 'both') {
        return (
          <Tabs
            id="preview-tabs"
            selectedTabId={previewTab}
            onChange={(id) => setPreviewTab(id as any)}
          >
            <Tab
              id="form"
              title="Live Preview"
              panel={
                <div className="preview-content">
                  <DynamicForm
                    schema={schema}
                    displayComponents={displayComponents}
                    onChange={setPreviewData}
                    columnsCount={previewColumnsCount}
                  />
                  <Divider />
                  <div className="preview-data">
                    <h5>Data</h5>
                    <pre>{JSON.stringify(previewData, null, 2)}</pre>
                  </div>
                </div>
              }
            />
            <Tab
              id="json"
              title="JSON Schema"
              panel={
                <div className="preview-content">
                  <pre>{JSON.stringify(schema, null, 2)}</pre>
                </div>
              }
            />
          </Tabs>
        )
      }

      if (previewMode === 'form') {
        return (
          <div className="preview-content">
            <DynamicForm
              schema={schema}
              displayComponents={displayComponents}
              onChange={setPreviewData}
              columnsCount={previewColumnsCount}
            />
            <Divider />
            <div className="preview-data">
              <h5>Data</h5>
              <pre>{JSON.stringify(previewData, null, 2)}</pre>
            </div>
          </div>
        )
      }

      return (
        <div className="preview-content">
          <pre>{JSON.stringify(schema, null, 2)}</pre>
        </div>
      )
    }

    return (
      <SchemaBuilderContext.Provider
        value={{
          schema,
          options,
          widgetDefinitions: resolvedWidgetDefinitions,
          selectedPath,
          expandedPaths,
          onSelect: setSelectedPath,
          onUpdate: handleUpdate,
          onAddChild: handleAddChildWithAccess,
          onAddSibling: handleAddSiblingWithAccess,
          onDelete: handleDeleteWithAccess,
          onToggleExpand: handleToggleExpand,
          onMoveUp: handleMoveUpWithAccess,
          onMoveDown: handleMoveDownWithAccess,
        }}
      >
        <div className={`schema-builder ${className || ''}`} style={style}>
          {activeViewMode === 'edit' && !hideTree && !hidden.tree && (
            <>
              <div
                className="schema-builder-left"
                style={{ width: leftPanelWidth }}
              >
                <SchemaTree />
              </div>
              <div
                className="schema-builder-resizer"
                onMouseDown={startResizing}
              />
            </>
          )}
          <div className="schema-builder-main">
            {!hidden.importExport || !hidden.preview ? (
              <div className="schema-builder-toolbar">
                {!hidden.importExport && (
                  <Button
                    text="Import JSON"
                    disabled={isReadonly}
                    onClick={() => {
                      setImportText(JSON.stringify(schema, null, 2))
                      setImportError(null)
                      setIsImportDialogOpen(true)
                    }}
                  />
                )}
                {!hidden.preview ? (
                  <ButtonGroup>
                    <Button
                      text="Edit"
                      active={activeViewMode === 'edit'}
                      intent={activeViewMode === 'edit' ? 'primary' : 'none'}
                      onClick={() => handleViewModeChange('edit')}
                    />
                    {previewMode !== 'none' && (
                      <Button
                        text="Preview"
                        active={activeViewMode === 'preview'}
                        intent={
                          activeViewMode === 'preview' ? 'primary' : 'none'
                        }
                        onClick={() => handleViewModeChange('preview')}
                      />
                    )}
                  </ButtonGroup>
                ) : null}
              </div>
            ) : null}

            <div
              className={
                activeViewMode === 'preview'
                  ? 'schema-builder-preview'
                  : 'schema-builder-middle'
              }
            >
              {activeViewMode === 'preview' ? (
                renderPreviewPanel()
              ) : hidden.propertyEditor ? null : (
                <PropertyEditor />
              )}
            </div>
          </div>
        </div>
        <Dialog
          isOpen={isImportDialogOpen}
          title="Import JSON Schema"
          className="schema-builder-import-dialog"
          onClose={() => setIsImportDialogOpen(false)}
        >
          <DialogBody>
            {importError && <Callout intent="danger">{importError}</Callout>}
            <CodeMirrorView
              value={importText}
              language="json"
              onChange={setImportText}
              lineWrapping
            />
          </DialogBody>
          <DialogFooter
            actions={
              <>
                <Button onClick={() => setIsImportDialogOpen(false)}>
                  Cancel
                </Button>
                <Button intent="primary" onClick={handleImportSchema}>
                  Apply
                </Button>
              </>
            }
          />
        </Dialog>
      </SchemaBuilderContext.Provider>
    )
  },
)
