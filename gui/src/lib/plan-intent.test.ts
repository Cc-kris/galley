import { describe, expect, it } from "vitest";

import { detectPlanIntent, detectWorthPlanning } from "./plan-intent";

describe("detectPlanIntent", () => {
  it("takes the goal from a leading planning verb", () => {
    expect(detectPlanIntent("帮我规划一下把图片上传改成拖拽")).toEqual({
      goal: "把图片上传改成拖拽",
      autoStart: true,
    });
    expect(detectPlanIntent("拆解：重做设置页")).toEqual({
      goal: "重做设置页",
      autoStart: true,
    });
    expect(detectPlanIntent("plan this migration")).toEqual({
      goal: "this migration",
      autoStart: true,
    });
  });

  it("recognises 'break X into tasks'", () => {
    expect(detectPlanIntent("把迁移数据库拆成任务")).toEqual({
      goal: "迁移数据库",
      autoStart: true,
    });
  });

  it("opens an empty card for a bare mode request", () => {
    expect(detectPlanIntent("进入计划模式")).toEqual({ goal: "", autoStart: false });
    expect(detectPlanIntent("plan mode")).toEqual({ goal: "", autoStart: false });
  });

  it("leaves ordinary sentences alone", () => {
    expect(detectPlanIntent("计划明天去跑步")).toBeNull();
    expect(detectPlanIntent("这个方案的重点是兼容旧数据")).toBeNull();
    expect(detectPlanIntent("我打算重构这一块")).toBeNull();
    expect(detectPlanIntent("")).toBeNull();
  });

  it("does not treat a bare '/ultraplan' as natural language", () => {
    // Slash syntax is handled by runLocalCommand, never by the detector.
    expect(detectPlanIntent("/ultraplan 做点什么")).toBeNull();
  });
});

describe("detectWorthPlanning", () => {
  it("notices a request that chains several actions", () => {
    expect(
      detectWorthPlanning(
        "把登录流程从 session 改成 JWT，然后补上单测，最后更新文档",
      ),
    ).not.toBeNull();
  });

  it("notices a request that spans a whole area", () => {
    expect(
      detectWorthPlanning(
        "把整个设置页重做一遍，所有分页都要统一成新的写法",
      ),
    ).not.toBeNull();
  });

  it("notices a list the user already wrote out", () => {
    expect(
      detectWorthPlanning(
        "1、把文档补完\n2、把所有任务跑一遍 e2e 测试\n3、出一版安装包",
      ),
    ).not.toBeNull();
  });

  it("stays quiet on short imperatives — the common case", () => {
    // These are the messages this feature would most easily ruin.
    expect(detectWorthPlanning("继续")).toBeNull();
    expect(detectWorthPlanning("把 bug 修复了")).toBeNull();
    expect(detectWorthPlanning("这个问题怎么解决？")).toBeNull();
    expect(detectWorthPlanning("生图失败了")).toBeNull();
    expect(detectWorthPlanning("")).toBeNull();
  });

  it("leaves pasted material alone", () => {
    // Someone's prompt, a log, a spec: not a request to plan anything.
    expect(
      detectWorthPlanning(
        "## 本轮环境（务必先读）\n你没有 MCP、没有内置工具；唯一能操作画布的方式是输出 canvas-tool 代码块，格式见下。",
      ),
    ).toBeNull();
    expect(
      detectWorthPlanning("看这个报错\n```\nthread 'main' panicked\n```\n然后帮我分析，再给个修法"),
    ).toBeNull();
    expect(detectWorthPlanning("x".repeat(900))).toBeNull();
  });

  it("never fires on slash syntax, which is already an explicit command", () => {
    expect(detectWorthPlanning("/plan 把整个设置页重做，然后补测试")).toBeNull();
  });
});
