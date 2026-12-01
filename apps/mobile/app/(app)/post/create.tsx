import {
  View, Text, StyleSheet, SafeAreaView, TouchableOpacity, Image, Alert,
  ScrollView
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useForm, Controller } from 'react-hook-form';
import { Ionicons } from '@expo/vector-icons';
import { getSportConfig } from '@sportup/shared';
import { theme } from '../../../src/theme';
import { AppTextInput, FormScreen, StickyActionBar, SportSwitcherChips } from '../../../src/components/common';
import { postService, resolveMediaUrl } from '../../../src/services/post.service';
import { mediaService } from '../../../src/services/media.service';
import { sportService } from '../../../src/services/sport.service';
import { eventService } from '../../../src/services/event.service';
import { activityService } from '../../../src/services/activity.service';
import { useAuthStore } from '../../../src/stores/auth.store';
import { UserTagInput } from '../../../src/components/common/UserTagInput';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

interface CreatePostForm {
  content: string;
}

type Step = 'compose' | 'preview';

export default function CreatePostScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    defaultSportId?: string;
    sportId?: string;
    eventId?: string;
    activityId?: string;
    runSessionId?: string;
  }>();
  const linkedEventId = params.eventId || undefined;
  const linkedActivityId = params.runSessionId || params.activityId || undefined;
  const isSportLocked = Boolean(linkedEventId || linkedActivityId);

  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState<Step>('compose');
  const [selectedSportId, setSelectedSportId] = useState<string | null>(
    params.sportId || params.defaultSportId || null
  );
  const [tags, setTags] = useState<Array<{ id: string; name: string; username: string; avatar?: string | null }>>([]);

  const { data: sports = [] } = useQuery({
    queryKey: ['sports'],
    queryFn: () => sportService.getSports(),
  });

  const { data: linkedEvent } = useQuery({
    queryKey: ['event', linkedEventId],
    queryFn: () => eventService.getEventById(linkedEventId!),
    enabled: Boolean(linkedEventId),
  });

  const { data: linkedActivity } = useQuery({
    queryKey: ['activity-detail', linkedActivityId],
    queryFn: () => activityService.getActivityDetails(linkedActivityId!),
    enabled: Boolean(linkedActivityId),
  });

  // Resolve and lock linked sport when linked to event or activity;
  // otherwise initialize from feed filter -> user's main sport -> General.
  useEffect(() => {
    if (linkedEvent?.sportId) {
      setSelectedSportId(linkedEvent.sportId);
      return;
    }
    if (linkedActivity) {
      if (linkedActivity.sportId) {
        setSelectedSportId(linkedActivity.sportId);
        return;
      }
      const slug =
        linkedActivity.sportType === 'RIDE'
          ? 'cycling'
          : linkedActivity.sportType === 'HIKE'
            ? 'hiking'
            : 'running';
      const match = sports.find((s) => s.name.toLowerCase() === slug);
      setSelectedSportId(match?.id || slug);
      return;
    }

    if (selectedSportId || sports.length === 0) return;

    const preferredFirst = user?.preferredSports?.[0];
    const matchedPreferred = preferredFirst
      ? sports.find(
          (s) =>
            s.id === preferredFirst ||
            s.name.toLowerCase() === preferredFirst.toLowerCase()
        )
      : undefined;
    const generalSport = sports.find((s) => s.name.toLowerCase() === 'general');

    setSelectedSportId(matchedPreferred?.id || generalSport?.id || 'general');
  }, [sports, linkedEvent, linkedActivity, user?.preferredSports]);

  const activeSportMeta = useMemo(() => {
    const found = sports.find(
      (s) =>
        s.id === selectedSportId ||
        s.name.toLowerCase() === (selectedSportId || '').toLowerCase()
    );
    const cfg = getSportConfig(found?.name || selectedSportId || 'general');
    return {
      label: found?.label || cfg.name,
      color: found?.color || cfg.color,
      icon: cfg.icon,
    };
  }, [sports, selectedSportId]);

  const { control, handleSubmit, watch, formState: { errors } } = useForm<CreatePostForm>({
    defaultValues: { content: '' }
  });

  const watchContent = watch('content');

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'We need access to your photos to upload media.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setImageUri(result.assets[0].uri);
    }
  };

  const goToPreview = () => {
    if (!selectedSportId) {
      Alert.alert('Category Required', 'Please select a sport category for your post.');
      return;
    }
    if (!watchContent?.trim() && !imageUri) {
      Alert.alert('Empty Post', 'Please add some text or an image before previewing.');
      return;
    }
    setStep('preview');
  };

  const onSubmit = async (data: CreatePostForm) => {
    if (!selectedSportId) {
      Alert.alert('Category Required', 'Please select a sport category before publishing.');
      return;
    }
    if (!data.content.trim() && !imageUri) {
      Alert.alert('Error', 'Please add some content or an image first.');
      return;
    }

    try {
      setIsLoading(true);
      let mediaIds: string[] | undefined;

      if (imageUri) {
        const uploaded = await mediaService.uploadMedia(imageUri);
        mediaIds = [uploaded.id];
      }

      await postService.createPost(
        data.content,
        mediaIds,
        tags.map((t) => t.id),
        selectedSportId,
        {
          eventId: linkedEventId,
          runSessionId: linkedActivityId,
        }
      );
      queryClient.invalidateQueries({ queryKey: ['feed'] });

      Alert.alert('🎉 Posted!', 'Your post has been shared with the community!', [
        { text: 'OK', onPress: () => router.replace('/(app)/(tabs)/feed') }
      ]);
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to create post');
    } finally {
      setIsLoading(false);
    }
  };

  if (step === 'preview') {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setStep('compose')}>
            <Text style={styles.backLink}>← Edit</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Preview Post</Text>
          <View style={{ width: 50 }} />
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.previewHint}>This is how your post will appear in the feed</Text>

          {/* Mock post card */}
          <View style={styles.previewCard}>
            <View style={styles.postHeader}>
              <View style={styles.avatarPlaceholder}>
                {user?.avatar ? (
                  <Image source={{ uri: resolveMediaUrl(user.avatar) }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarLetter}>{user?.name?.charAt(0) || '?'}</Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.authorName}>{user?.name || 'You'}</Text>
                <Text style={styles.authorMeta}>@{user?.username || 'you'} · just now</Text>
              </View>
              <View style={[styles.sportBadgePill, { borderColor: activeSportMeta.color }]}>
                <Ionicons name={activeSportMeta.icon as any} size={12} color={activeSportMeta.color} />
                <Text style={[styles.sportBadgePillText, { color: activeSportMeta.color }]}>
                  {activeSportMeta.label}
                </Text>
              </View>
            </View>

            {watchContent ? (
              <Text style={styles.postContent}>{watchContent}</Text>
            ) : null}

            {imageUri && (
              <Image source={{ uri: imageUri }} style={styles.previewImage} resizeMode="cover" />
            )}

            {tags.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {tags.map(t => (
                  <View key={t.id} style={{ backgroundColor: 'rgba(255,107,53,0.15)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12 }}>
                    <Text style={{ color: theme.colors.primary, fontSize: 12, fontWeight: '600' }}>@{t.username}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.previewActionsRow}>
              <Text style={styles.previewActionText}>❤️ 0</Text>
              <Text style={styles.previewActionText}>💬 0</Text>
              <Text style={styles.previewActionText}>🔗 Share</Text>
            </View>
          </View>
        </ScrollView>

        <StickyActionBar
          primaryButton={{
            label: 'Publish Post 🚀',
            onPress: handleSubmit(onSubmit),
            isLoading,
          }}
          secondaryButton={{
            label: '← Back to Edit',
            onPress: () => setStep('compose'),
            variant: 'ghost',
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <FormScreen
      header={
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.backLink}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title}>New Post</Text>
          <TouchableOpacity onPress={goToPreview}>
            <Text style={styles.previewLink}>Preview</Text>
          </TouchableOpacity>
        </View>
      }
      footer={
        <StickyActionBar
          primaryButton={{
            label: 'Publish Post 🚀',
            onPress: handleSubmit(onSubmit),
            isLoading,
            disabled: isLoading || !selectedSportId || (!watchContent?.trim() && !imageUri),
          }}
          secondaryButton={{
            label: 'Preview',
            onPress: goToPreview,
            variant: 'outline',
            disabled: isLoading,
          }}
        />
      }
      contentContainerStyle={styles.scroll}
    >
      {/* Sport Category Selector (Required; locked if linked to activity/event) */}
      <View style={styles.categoryHeaderRow}>
        <Text style={styles.sectionTitleTop} maxFontSizeMultiplier={1.3}>
          Category *
        </Text>
        {isSportLocked ? (
          <View style={styles.lockedBadge}>
            <Ionicons name="lock-closed" size={12} color={theme.colors.primary} />
            <Text style={styles.lockedBadgeText} maxFontSizeMultiplier={1.3}>
              Linked to {linkedEventId ? 'event' : 'activity'}
            </Text>
          </View>
        ) : null}
      </View>
      <SportSwitcherChips
        showAll={false}
        includeGeneral={true}
        selectedSportId={selectedSportId}
        sports={sports}
        disabled={isSportLocked}
        onSelect={(sportId) => {
          if (sportId && !isSportLocked) {
            setSelectedSportId(sportId);
          }
        }}
      />

      {/* Compact Live Preview visible while composing */}
      <View style={styles.livePreviewBox}>
        <View style={styles.livePreviewHeader}>
          <Text style={styles.livePreviewBadge} maxFontSizeMultiplier={1.3}>
            LIVE PREVIEW
          </Text>
          <View style={[styles.sportBadgePill, { borderColor: activeSportMeta.color }]}>
            <Ionicons name={activeSportMeta.icon as any} size={11} color={activeSportMeta.color} />
            <Text style={[styles.sportBadgePillText, { color: activeSportMeta.color }]} maxFontSizeMultiplier={1.3}>
              {activeSportMeta.label}
            </Text>
          </View>
        </View>
        <Text
          style={[
            styles.livePreviewText,
            !watchContent?.trim() && styles.livePreviewPlaceholder,
          ]}
          numberOfLines={3}
          maxFontSizeMultiplier={1.3}
        >
          {watchContent?.trim()
            ? watchContent
            : 'Start typing below — your post updates live here...'}
        </Text>
        {imageUri || tags.length > 0 ? (
          <View style={styles.livePreviewExtras}>
            {imageUri ? (
              <View style={styles.livePreviewThumbRow}>
                <Image source={{ uri: imageUri }} style={styles.livePreviewThumb} />
                <Text style={styles.livePreviewTagText} maxFontSizeMultiplier={1.3}>
                  Photo attached
                </Text>
              </View>
            ) : null}
            {tags.slice(0, 3).map((t) => (
              <View key={t.id} style={styles.livePreviewTagChip}>
                <Text style={styles.livePreviewTagText} maxFontSizeMultiplier={1.3}>
                  @{t.username}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <Controller
        control={control}
        name="content"
        render={({ field: { onChange, onBlur, value } }) => (
          <AppTextInput
            label="What's on your mind?"
            placeholder="Share your latest workout, route, or thoughts with the community..."
            multiline
            minHeight={100}
            maxHeight={200}
            onBlur={onBlur}
            onChangeText={onChange}
            value={value}
            error={errors.content?.message}
          />
        )}
      />

      <Text style={styles.sectionTitle}>Add Photo</Text>
      {imageUri ? (
        <View style={styles.imagePreviewContainer}>
          <Image source={{ uri: imageUri }} style={styles.imagePreview} />
          <TouchableOpacity onPress={() => setImageUri(null)} style={styles.removeImageBtn}>
            <Text style={styles.removeText}>✕ Remove</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={styles.uploadBox} onPress={pickImage}>
          <Text style={styles.uploadIcon}>📷</Text>
          <Text style={styles.uploadText}>Select Photo</Text>
          <Text style={styles.uploadHint}>JPEG, PNG, WebP supported</Text>
        </TouchableOpacity>
      )}

      <Text style={styles.sectionTitle}>Tag People</Text>
      <UserTagInput tags={tags} onTagsChange={setTags} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { padding: theme.spacing.xl, paddingBottom: 24 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  backLink: {
    color: theme.colors.textMuted,
    fontFamily: theme.typography.fontFamily.medium,
    fontSize: theme.typography.size.sm,
  },
  previewLink: {
    color: theme.colors.primary,
    fontFamily: theme.typography.fontFamily.bold,
    fontSize: theme.typography.size.sm,
  },
  title: {
    fontSize: theme.typography.size.xl,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
  },
  previewHint: {
    color: theme.colors.textMuted,
    fontFamily: theme.typography.fontFamily.regular,
    fontSize: theme.typography.size.sm,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
  },
  previewCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.xl,
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  avatarPlaceholder: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: theme.colors.surfaceElevated,
    justifyContent: 'center', alignItems: 'center',
    marginRight: theme.spacing.sm, overflow: 'hidden',
  },
  avatarImg: { width: 40, height: 40, borderRadius: 20 },
  avatarLetter: { color: theme.colors.text, fontSize: 18, fontFamily: theme.typography.fontFamily.bold },
  authorName: { color: theme.colors.text, fontFamily: theme.typography.fontFamily.bold, fontSize: theme.typography.size.md },
  authorMeta: { color: theme.colors.textMuted, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.size.xs },
  postContent: {
    color: theme.colors.textSecondary,
    fontFamily: theme.typography.fontFamily.regular,
    fontSize: theme.typography.size.md,
    lineHeight: 22,
    marginBottom: theme.spacing.sm,
  },
  previewImage: { width: '100%', height: 200, borderRadius: theme.border.radius.md, marginBottom: theme.spacing.sm },
  previewActionsRow: { flexDirection: 'row', gap: theme.spacing.xl, paddingTop: theme.spacing.sm, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  previewActionText: { color: theme.colors.textMuted, fontFamily: theme.typography.fontFamily.medium, fontSize: theme.typography.size.sm },
  sectionTitle: {
    fontSize: theme.typography.size.md,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing.sm,
  },
  uploadBox: {
    height: 150, backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg, borderWidth: 1,
    borderColor: theme.colors.surfaceElevated, borderStyle: 'dashed',
    justifyContent: 'center', alignItems: 'center', marginBottom: theme.spacing.xl,
  },
  uploadIcon: { fontSize: 32, marginBottom: theme.spacing.xs },
  uploadText: { color: theme.colors.textMuted, fontFamily: theme.typography.fontFamily.medium },
  uploadHint: { color: theme.colors.textMuted, fontFamily: theme.typography.fontFamily.regular, fontSize: theme.typography.size.xs, marginTop: 4 },
  imagePreviewContainer: { marginBottom: theme.spacing.xl, alignItems: 'center' },
  imagePreview: { width: '100%', height: 200, borderRadius: theme.border.radius.lg, marginBottom: theme.spacing.sm },
  removeImageBtn: { paddingVertical: theme.spacing.xs },
  removeText: { color: theme.colors.error, fontFamily: theme.typography.fontFamily.medium },
  livePreviewBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.border.radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.25)',
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  livePreviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  livePreviewBadge: {
    color: theme.colors.primary,
    fontSize: 10,
    fontFamily: theme.typography.fontFamily.bold,
    letterSpacing: 0.8,
  },
  livePreviewMeta: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.size.xs,
  },
  livePreviewText: {
    color: theme.colors.text,
    fontSize: theme.typography.size.sm,
    lineHeight: 20,
  },
  livePreviewPlaceholder: {
    color: theme.colors.textMuted,
    fontStyle: 'italic',
  },
  livePreviewExtras: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  livePreviewThumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingRight: 8,
    borderRadius: 8,
    overflow: 'hidden',
  },
  livePreviewThumb: {
    width: 24,
    height: 24,
  },
  livePreviewTagChip: {
    backgroundColor: 'rgba(255,107,53,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  livePreviewTagText: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  sectionTitleTop: {
    fontSize: theme.typography.size.sm,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
  },
  lockedBadgeText: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: '600',
  },
  sportBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  sportBadgePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
