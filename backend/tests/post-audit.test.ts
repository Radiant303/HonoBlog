import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { inputFromPost, postInput } from "./helpers";
import { operationsFixture } from "./operations-fixture";

let site: Awaited<ReturnType<typeof operationsFixture>>;
beforeEach(async () => { site = await operationsFixture(); });
afterEach(() => site.cleanup());

function postAudits() {
  return site.database.query<{ actor: number; action: string; target: string; version: number }>(
    `SELECT actor_user_id AS actor, action, target, json_extract(metadata_json, '$.version') AS version
     FROM audit_logs WHERE action LIKE 'posts.%' ORDER BY id`,
  ).all();
}

function rejectPostAudits() {
  site.database.query(`CREATE TEMP TRIGGER reject_post_audit AFTER INSERT ON audit_logs
    WHEN NEW.action LIKE 'posts.%' BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END`).run();
}

const path = "/api/admin/posts";

test("创建、编辑、发布、撤回和删除文章各写一条对应版本的审计记录", async () => {
  const { admin, call } = site;
  const post = postInput({ slug: "audit-test" });
  const created = await call(path, admin, { post, status: "draft" });
  expect(created.status).toBe(201);
  const id = created.data.post.id;
  const url = `${path}/${id}`;
  expect((await call(url, admin, { post, status: "draft", version: 1 }, "PUT")).status).toBe(200);
  expect((await call(url + "/publish", admin, { version: 2 })).status).toBe(200);
  expect((await call(url, admin, { post, status: "published", version: 3 }, "PUT")).status).toBe(200);
  expect((await call(url + "/unpublish", admin, { version: 4 })).status).toBe(200);
  expect((await call(url, admin, { version: 5 }, "DELETE")).status).toBe(200);
  expect((await call(url, admin, { version: 5 }, "DELETE")).status).toBe(404);
  const actions = ["create_draft", "save_draft", "publish", "update", "unpublish", "delete"];
  expect(postAudits()).toEqual(actions.map((action, index) => ({
    actor: 1, action: `posts.${action}`, target: String(id), version: index + 1,
  })));
});

test("重复发布仍记录当前版本，版本冲突不写审计", async () => {
  const { admin, call } = site;
  const created = await call(path, admin, { post: postInput({ slug: "published" }), status: "published" });
  expect(created.status).toBe(201);
  const { id, version } = created.data.post;
  const publish = `${path}/${id}/publish`;
  const repeated = await call(publish, admin, { version });
  expect(repeated.data.post.version).toBe(version);
  expect((await call(publish, admin, { version: version + 1 })).status).toBe(409);
  const entry = { actor: 1, action: "posts.publish", target: String(id), version };
  expect(postAudits()).toEqual([entry, entry]);
});

test("审计写入失败时，回滚新文章、编辑内容、分类、标签和全文索引", async () => {
  const { admin, call, post, repository, query } = site;
  const originalTerms = repository.listTaxonomyOptions();
  const changed = inputFromPost(post, {
    slug: "rollback", title: "回滚测试", contentMarkdown: "审计失败的正文",
    tags: [{ name: "新标签" }], categories: [{ name: "新分类" }],
  });
  rejectPostAudits();
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    for (const status of ["draft", "published"]) {
      const created = await call(path, admin, { post: changed, status });
      expect(created.status).toBe(500);
      expect(site.database.query("SELECT id FROM posts WHERE slug = 'rollback'").get()).toBeNull();
      const edited = await call(`${path}/${post.id}`, admin, { post: changed, status, version: post.version }, "PUT");
      expect(edited.status).toBe(500);
      expect(repository.getById(post.id)).toEqual(post);
      expect(repository.listTaxonomyOptions()).toEqual(originalTerms);
      expect(query.searchPosts({ query: "审计失败", scope: "content", page: 1, pageSize: 10 }).total).toBe(0);
      expect(query.searchPosts({ query: "正文内容", scope: "content", page: 1, pageSize: 10 }).total).toBe(1);
      expect(postAudits()).toEqual([]);
    }
  } finally {
    log.mockRestore();
  }
});

test("批量删除的审计失败时整批回滚，重试成功时只记录一次批量操作", async () => {
  const { admin, call, database, post, repository, write } = site;
  const second = await write.createDraft(postInput({ slug: "batch-draft" }));
  const items = [post, second].map(({ id, version }) => ({ id, version }));
  const url = `${path}/bulk-delete`;
  rejectPostAudits();
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await call(url, admin, { items })).status).toBe(500);
  } finally {
    log.mockRestore();
  }
  expect(repository.getById(post.id)).toEqual(post);
  expect(repository.getById(second.id)).toEqual(second);
  expect(postAudits()).toEqual([]);
  database.query("DROP TRIGGER reject_post_audit").run();
  expect((await call(url, admin, { items })).data.deleted).toBe(2);
  expect(postAudits().map(entry => entry.action)).toEqual(["posts.bulk_delete"]);
});

test("审计写入失败时，发布、撤回和移入回收站均保留原状态和版本", async () => {
  const { admin, call, post, repository, write } = site;
  const draft = await write.createDraft(postInput({ slug: "draft" }));
  rejectPostAudits();
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    for (const [original, suffix, method] of [
      [draft, "/publish", "POST"], [post, "/unpublish", "POST"], [post, "", "DELETE"],
    ] as const) {
      const result = await call(`${path}/${original.id}${suffix}`, admin, { version: original.version }, method);
      expect(result.status).toBe(500);
      expect(repository.getById(original.id)).toEqual(original);
      expect(postAudits()).toEqual([]);
    }
  } finally {
    log.mockRestore();
  }
});
