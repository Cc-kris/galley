import { describe, expect, it } from "vitest";

import { detectPlanIntent } from "./plan-intent";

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
