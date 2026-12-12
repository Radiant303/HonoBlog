## 项目目录层级职责

- data：数据文件目录，存放 SQLite 数据库文件。
- src：项目源代码目录。
  - common：公共定义层，存放公共常量、枚举、类型、接口及异常定义。
  - database：数据持久化层，负责数据库连接、表结构管理及数据访问。
  - routers：路由层，负责 API 路由注册、请求接收、参数校验及响应返回。
  - services：业务服务层，负责核心业务逻辑、业务规则处理及跨模块协作。
    - agents：Agent 核心层，基于 `pi-agent-core` 和 `pi-ai` 构建 Agent 能力。
  - utils：工具层，存放通用工具函数及可复用的辅助方法。
- tests：测试目录，存放单元测试、集成测试及端到端测试。

## 数据链路

1. routers 接收请求并完成参数校验。
2. routers 调用 services 中对应的业务方法。
3. services 执行业务逻辑，按需调用 database 进行数据读写。
4. services 返回业务处理结果。
5. routers 将结果封装为 HTTP Response 并返回。

## 依赖约定

模块之间最好遵循单向依赖原则，除utils外禁止反向依赖及循环依赖。

routers：仅允许依赖 common、utils、services。
services：仅允许依赖 common、utils、database。
database：仅允许依赖 common、utils。
common：不允许依赖其他业务层及基础设施层。
utils：仅允许依赖 common，不允许依赖业务层及基础设施层。
tests：允许依赖所有生产代码模块，不允许生产代码依赖 tests，测试模块之间尽量保持独立，避免测试之间产生隐式依赖

## 架构约束

单向依赖：模块只能按照规定的依赖方向进行调用，禁止循环依赖。
职责单一：各层只处理自身职责，不跨层承担其他模块的工作。
业务隔离：业务逻辑统一放在 services，routers 不承载复杂业务逻辑。
数据隔离：数据库访问统一通过 database 层提供的接口完成，禁止其他层直接操作数据库连接。
异常规范：公共异常定义在 common，业务异常由 services 负责抛出，routers 负责转换为 HTTP 响应。
测试隔离：测试代码独立于业务代码，优先通过模块公开接口验证功能。
