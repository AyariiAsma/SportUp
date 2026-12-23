import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { theme } from '../../../src/theme';
import { postService, resolveMediaUrl } from '../../../src/services/post.service';

export default function PostDetailScreen() {
  const router = useRouter();
  const { id, commentId } = useLocalSearchParams<{ id: string; commentId?: string }>();
  const scrollRef = useRef<any>(null);
  const commentOffsets = useRef<Record<string, number>>({});

  const {
    data: post,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['post', id],
    queryFn: () => postService.getPost(id!),
    enabled: Boolean(id),
    retry: false,
  });

  const { data: comments = [] } = useQuery({
    queryKey: ['post-comments', id],
    queryFn: () => postService.getComments(id!),
    enabled: Boolean(id && post),
  });

  useEffect(() => {
    if (!commentId || comments.length === 0) return;
    const t = setTimeout(() => {
      const y = commentOffsets.current[commentId];
      if (typeof y === 'number') {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - 40), animated: true });
      }
    }, 250);
    return () => clearTimeout(t);
  }, [commentId, comments]);

  const status = (error as any)?.response?.status;
  const isUnavailable = isError && (status === 404 || status === 403);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Post</Text>
        <View style={{ width: 38 }} />
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : isUnavailable || !post ? (
        <View style={styles.centered}>
          <Ionicons name="document-text-outline" size={52} color={theme.colors.textMuted} />
          <Text style={styles.unavailableTitle}>This post is no longer available</Text>
          <Text style={styles.unavailableSub}>
            It may have been deleted or set to private by its author.
          </Text>
          <TouchableOpacity
            style={styles.homeBtn}
            onPress={() => router.replace('/(app)/(tabs)/home' as any)}
          >
            <Text style={styles.homeBtnText}>Back to Home</Text>
          </TouchableOpacity>
        </View>
      ) : isError ? (
        <View style={styles.centered}>
          <Ionicons name="cloud-offline-outline" size={44} color={theme.colors.textMuted} />
          <Text style={styles.unavailableTitle}>Could not load post</Text>
          <TouchableOpacity style={styles.homeBtn} onPress={() => refetch()}>
            <Text style={styles.homeBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.authorRow}
              onPress={() => router.push(`/(app)/user/${post.author.id}` as any)}
            >
              {post.author.avatar ? (
                <Image
                  source={{ uri: resolveMediaUrl(post.author.avatar) }}
                  style={styles.avatar}
                />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarText}>
                    {(post.author.name || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.authorName}>{post.author.name}</Text>
                <Text style={styles.meta}>
                  @{post.author.username} ·{' '}
                  {formatDistanceToNow(new Date(post.createdAt), { addSuffix: true })}
                </Text>
              </View>
            </TouchableOpacity>

            {post.content ? <Text style={styles.body}>{post.content}</Text> : null}

            {(post.media || []).map((m) =>
              m.type === 'IMAGE' ? (
                <Image
                  key={m.id}
                  source={{ uri: resolveMediaUrl(m.url) }}
                  style={styles.mediaImg}
                  resizeMode="cover"
                />
              ) : null
            )}

            <View style={styles.statsRow}>
              <Text style={styles.meta}>{post.likesCount ?? 0} likes</Text>
              <Text style={styles.meta}>{post.commentsCount ?? comments.length} comments</Text>
            </View>
          </View>

          <Text style={styles.commentsHeading}>Comments</Text>
          {comments.length === 0 ? (
            <Text style={styles.meta}>No comments yet.</Text>
          ) : (
            comments.map((c) => {
              const isHighlighted = Boolean(commentId && c.id === commentId);
              return (
                <View
                  key={c.id}
                  onLayout={(e) => {
                    commentOffsets.current[c.id] = e.nativeEvent.layout.y;
                  }}
                  style={[styles.commentCard, isHighlighted && styles.commentHighlighted]}
                >
                  <Text style={styles.commentAuthor}>{c.author?.name || 'Athlete'}</Text>
                  <Text style={styles.commentBody}>{c.content}</Text>
                  <Text style={styles.commentTime}>
                    {formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '800' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  unavailableTitle: { color: theme.colors.text, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  unavailableSub: { color: theme.colors.textMuted, fontSize: 13, textAlign: 'center' },
  homeBtn: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
  },
  homeBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: {
    backgroundColor: theme.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: theme.colors.primary, fontWeight: '800', fontSize: 16 },
  authorName: { color: theme.colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: theme.colors.textMuted, fontSize: 12 },
  body: { color: theme.colors.text, fontSize: 15, lineHeight: 22 },
  mediaImg: { width: '100%', height: 240, borderRadius: 12 },
  statsRow: {
    flexDirection: 'row',
    gap: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  commentsHeading: { color: theme.colors.text, fontSize: 14, fontWeight: '800', marginTop: 4 },
  commentCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  commentHighlighted: {
    borderColor: theme.colors.primary,
    backgroundColor: 'rgba(255,107,53,0.12)',
  },
  commentAuthor: { color: theme.colors.text, fontSize: 13, fontWeight: '700' },
  commentBody: { color: theme.colors.text, fontSize: 13, lineHeight: 19 },
  commentTime: { color: theme.colors.textMuted, fontSize: 11 },
});
