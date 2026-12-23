import { api, getApiUrl } from './api';
import type { ApiResponse } from '@sportup/shared';

export interface PostAuthor {
  id: string;
  name: string;
  username: string;
  avatar?: string;
}

export interface PostComment {
  id: string;
  content: string;
  authorId: string;
  author: PostAuthor;
  createdAt: string;
  parentCommentId?: string;
  replies?: PostComment[];
}

export interface PostMedia {
  id: string;
  url: string;
  type: 'IMAGE' | 'VIDEO';
  mimeType: string;
}

export interface PostTag {
  id: string;
  user: {
    id: string;
    name: string;
    username: string;
  };
}

export interface PostSport {
  id: string;
  name: string;
  label: string;
  icon?: string;
  color?: string;
}

export interface Post {
  id: string;
  content?: string;
  category: string;
  sportId: string;
  sport?: PostSport | null;
  eventId?: string | null;
  runSessionId?: string | null;
  authorId: string;
  author: PostAuthor;
  media: PostMedia[];
  tags?: PostTag[];
  likesCount: number;
  commentsCount: number;
  createdAt: string;
  updatedAt?: string;
  isLiked?: boolean;
  isPublic: boolean;
}

export function resolveMediaUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  
  const baseUrl = getApiUrl(); // e.g. http://10.13.54.159:3000/api/v1
  if (url.startsWith('/api/v1')) {
    const origin = baseUrl.replace('/api/v1', '');
    return `${origin}${url}`;
  }
  return `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export const postService = {
  async getFeed(
    page = 1,
    limit = 20,
    sportId?: string | null,
    cursor?: string | null
  ): Promise<{
    posts: Post[];
    total: number;
    totalPages: number;
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const response = await api.get<ApiResponse<Post[]>>('/feed', {
      params: {
        limit,
        ...(cursor ? { cursor } : { page }),
        ...(sportId ? { sportId } : {}),
      },
    });
    const data = response.data as any;
    return {
      posts: data.data || [],
      total: data.pagination?.total || 0,
      totalPages: data.pagination?.totalPages || 1,
      nextCursor: data.pagination?.nextCursor ?? null,
      hasMore: Boolean(data.pagination?.hasMore),
    };
  },

  async createPost(
    content: string,
    mediaIds?: string[],
    tags?: string[],
    sportId?: string,
    links?: { eventId?: string; runSessionId?: string; activityId?: string }
  ): Promise<Post> {
    const response = await api.post<ApiResponse<Post>>('/posts', {
      content,
      mediaIds,
      tags,
      ...(sportId ? { sportId } : {}),
      ...(links?.eventId ? { eventId: links.eventId } : {}),
      ...(links?.runSessionId ? { runSessionId: links.runSessionId } : {}),
      ...(links?.activityId ? { activityId: links.activityId } : {}),
    });
    return response.data.data;
  },

  async updatePost(
    id: string,
    content: string,
    mediaIds?: string[],
    sportId?: string
  ): Promise<Post> {
    const response = await api.put<ApiResponse<Post>>(`/posts/${id}`, {
      content,
      mediaIds,
      ...(sportId ? { sportId } : {}),
    });
    return response.data.data;
  },

  async deletePost(id: string): Promise<void> {
    await api.delete(`/posts/${id}`);
  },

  async likePost(id: string): Promise<void> {
    await api.post(`/posts/${id}/like`);
  },

  async unlikePost(id: string): Promise<void> {
    await api.delete(`/posts/${id}/like`);
  },

  async getPost(postId: string): Promise<Post> {
    const res = await api.get<ApiResponse<Post>>(`/posts/${postId}`);
    return res.data.data;
  },

  async getComments(postId: string): Promise<PostComment[]> {
    const response = await api.get<ApiResponse<PostComment[]>>(`/posts/${postId}/comments`);
    return response.data.data;
  },

  async addComment(postId: string, content: string, parentCommentId?: string): Promise<PostComment> {
    const response = await api.post<ApiResponse<PostComment>>(`/posts/${postId}/comments`, {
      content,
      parentCommentId,
    });
    return response.data.data;
  },

  async editComment(postId: string, commentId: string, content: string): Promise<PostComment> {
    const response = await api.put<ApiResponse<PostComment>>(`/posts/${postId}/comments/${commentId}`, { content });
    return response.data.data;
  },

  async deleteComment(postId: string, commentId: string): Promise<void> {
    await api.delete(`/posts/${postId}/comments/${commentId}`);
  },

  async toggleCommentLike(postId: string, commentId: string): Promise<{ liked: boolean }> {
    const res = await api.post<ApiResponse<{ liked: boolean }>>(
      `/posts/${postId}/comments/${commentId}/like`
    );
    return res.data.data;
  },
};
