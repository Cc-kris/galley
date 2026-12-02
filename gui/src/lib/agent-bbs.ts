/** Shared agent bulletin board. Kept outside conversation/core logging on purpose. */
export interface AgentBbsPost {
  id: string;
  sessionId: string;
  topic: string;
  author: string;
  content: string;
  createdAt: string;
  readBy: string[];
}

export function partitionPosts(
  posts: readonly AgentBbsPost[],
  sessionId: string,
  topic: string,
): AgentBbsPost[] {
  return posts
    .filter((post) => post.sessionId === sessionId && post.topic === topic)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function unreadCount(posts: readonly AgentBbsPost[], reader: string): number {
  return posts.filter((post) => post.author !== reader && !post.readBy.includes(reader)).length;
}

export function markPartitionRead(
  posts: readonly AgentBbsPost[],
  sessionId: string,
  topic: string,
  reader: string,
): AgentBbsPost[] {
  return posts.map((post) =>
    post.sessionId === sessionId && post.topic === topic && !post.readBy.includes(reader)
      ? { ...post, readBy: [...post.readBy, reader] }
      : post,
  );
}

export function createPost(
  posts: readonly AgentBbsPost[],
  input: Pick<AgentBbsPost, "sessionId" | "topic" | "author" | "content">,
  now = new Date(),
): AgentBbsPost[] {
  const content = input.content.trim();
  if (!content || !input.sessionId.trim() || !input.topic.trim() || !input.author.trim()) return [...posts];
  return [
    ...posts,
    {
      ...input,
      sessionId: input.sessionId.trim(),
      topic: input.topic.trim(),
      author: input.author.trim(),
      content,
      id: `${now.getTime()}-${Math.random().toString(36).slice(2, 9)}`,
      createdAt: now.toISOString(),
      readBy: [input.author.trim()],
    },
  ];
}
