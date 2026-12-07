# 动态表单纯展示布局

文档状态：现行实现。配置使用方法参见根 README 的“纯展示内容与可折叠分组”。

## 1. 整体架构

`properties` 定义数据契约，`ui.order` 定义展示顺序和视觉分组。排序项为字段名字符串或展示节点对象，不额外引入一棵重复定义字段类型、校验和默认值的 Schema。

数据流分为两条：

1. `getFieldOrder({ order, properties })` 递归提取字段名、去重、过滤未知字段，并按 `properties` 顺序补齐遗漏字段。`SchemaParser` 继续使用字符串键解析真实字段。
2. `DynamicForm` 保留现有 Variant、联动和有效 Schema 处理，生成字段元素。`FormLayout` 使用原始 `ui.order` 将这些元素组织进展示组件。

展示节点不生成 `FieldConfig`，不注册 Controller，不参与默认值、校验、transform 和提交过滤。

## 2. 核心类/组件设计

### 配置类型

`UIOrderItem = string | UIOrderDisplayNode`。展示节点包含：

| 属性        | 含义                                                   |
| ----------- | ------------------------------------------------------ |
| `id`        | 同级唯一、稳定的节点标识，用于 React key；不是字段路径 |
| `component` | `displayComponents` 注册表中的组件名                   |
| `props`     | 静态组件参数，配置文件中应使用可序列化值               |
| `children`  | 可选子布局项；视觉分组与父布局共享真实对象作用域       |

真实嵌套对象的 `ui.order` 只引用该对象的直接属性。视觉分组无论嵌套多少层，都不添加数据路径前缀。

根对象和真正的嵌套对象均支持只配置展示节点、没有 properties 的 Schema。

### 展示组件注册与契约

`DynamicForm.displayComponents` 与输入组件 `widgets` 独立。通过 `DisplayComponentsContext` 共享给真正的嵌套表单和数组对象项；独立的 `DynamicForm` 创建新的注册表边界。`SchemaBuilder.displayComponents` 传入其表单预览。

静态 `props` 展开传入组件，以下运行时属性由框架注入且优先级更高：

| 属性                | 含义                                                   |
| ------------------- | ------------------------------------------------------ |
| `nodeId`            | 当前展示节点标识                                       |
| `children`          | 框架渲染的子字段容器；没有配置 children 时为 undefined |
| `collapsed`         | 当前折叠状态                                           |
| `onCollapsedChange` | 更新折叠状态                                           |
| `errorCount`        | 有错误的直接数据字段引用数量；一个嵌套对象引用计为一项 |

容器组件应始终渲染 `children`，通过 `onCollapsedChange` 请求折叠。框架隐藏子字段容器但保留挂载。组件自行条件卸载 children 会改变挂载行为，不属于框架提供的折叠契约。

## 3. 实现细节

### 排序与归属

- 未配置或配置空数组：真实字段按 `properties` 顺序渲染。
- 已声明的内容先渲染；未引用字段追加到当前真实对象布局末尾，不追加到视觉分组内部。
- 递归识别分组中的引用；重复字段只保留首次出现的位置，未知字段忽略。
- 在显隐判断之前确定字段归属。因此隐藏字段不会被错误补齐到末尾。
- 独立提示和空分组默认保留，不随任意子字段的显隐消失。

### 折叠与错误

`props.defaultCollapsed` 只作为初始状态。框架维护每个稳定节点的折叠状态，折叠时保留字段挂载、值、校验与提交。错误数量变化或再次提交且仍有错误时，相关祖先展示分组自动展开。

`errorCount` 来自真实字段的 RHF 错误状态，不通过表单数据中的假字段承载。布局卸载后折叠状态销毁；重新挂载按默认状态初始化。

### 多列与异常配置

展示节点默认横跨当前布局所有列，分组内子字段沿用当前列数，字段 `ui.colSpan` 继续生效。真正嵌套对象仍使用自身的列数配置。

未注册组件时显示英文配置错误，并展开保留子字段，避免字段因缺失组件而不可访问。导入配置会递归校验排序项的基本形状；直接通过 TypeScript 传入的 Schema 应遵循类型契约。

### SchemaBuilder

重命名或删除字段时，递归更新其所属对象的 `ui.order` 引用，保留展示组件参数与空容器，不修改其他真实对象的排序。导入时跳过 `ui.order` 的数字约束规范化，防止静态组件参数被改写。

当前通过 JSON 导入配置展示节点，尚未提供展示布局的可视化树编辑器。SchemaBuilder 的字段上下移动操作修改 `properties` 顺序；显式声明在 `ui.order` 中的字段位置仍以 `ui.order` 为准。

动态 Schema 合并沿用现有浅合并：提供新的 `ui.order` 时整体替换该数组，不提供则保留原配置。失效字段引用忽略，新增未引用字段追加。

## 4. 使用示例

```tsx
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
        props: { title: 'Account', defaultCollapsed: true },
        children: ['email', 'username'],
      },
    ],
  },
}
```

纯字段顺序为 `['email', 'username', 'remark']`，`remark` 渲染在分组外的末尾。提交数据仍为 `{ username, email, remark }`。

## 5. 最佳实践

- 将稳定的组件注册表定义在模块级，或使用 useMemo 缓存。
- 节点 id 保持稳定且同级唯一；运行时状态不写入 Schema 或表单数据。
- 展示组件只负责视觉结构，输入控件继续使用 `widgets`。
- 折叠不代表字段不适用；业务排除应通过有效 Schema 或已有字段联动表达。
- 所有需要精确定位的字段都写入 order，其余字段明确接受末尾追加规则。

## 6. 实现计划

1. 已完成：配置类型及 getFieldOrder 接入 SchemaParser。
2. 已完成：展示组件注册、分组布局、折叠和错误展开。
3. 已完成：SchemaBuilder 引用维护、导入检查及预览注册表传递。
4. 验证：排序工具、解析器、动态表单集成和 SchemaBuilder 回归测试。

## 7. 总结

布局结构与数据字段分离，通过现有排序入口承载展示配置。原有字段处理仍消费字符串顺序，自定义展示组件负责外观，框架负责字段归属和折叠生命周期。
