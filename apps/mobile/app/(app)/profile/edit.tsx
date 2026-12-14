import { View, Text, StyleSheet, Alert, TouchableOpacity, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateProfileSchema, type UpdateProfileInput, type Sport } from '@sportup/shared';
import * as ImagePicker from 'expo-image-picker';
import { useQueryClient } from '@tanstack/react-query';
import { theme } from '../../../src/theme';
import { AppTextInput, FormScreen, StickyActionBar } from '../../../src/components/common';
import { AddressSelector } from '../../../src/components/common/AddressSelector';
import { useAuthStore } from '../../../src/stores/auth.store';
import { authService } from '../../../src/services/auth.service';
import { mediaService } from '../../../src/services/media.service';
import { sportService } from '../../../src/services/sport.service';
import { resolveMediaUrl } from '../../../src/services/post.service';
import { api } from '../../../src/services/api';
import { useEffect, useState } from 'react';

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, setUser } = useAuthStore();
  const queryClient = useQueryClient();
  const [isLoading, setIsLoading] = useState(false);
  const [isImageChanged, setIsImageChanged] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(
    user?.avatar ? resolveMediaUrl(user.avatar) : null
  );
  const [sports, setSports] = useState<Sport[]>([]);
  const [selectedSportIds, setSelectedSportIds] = useState<string[]>(
    user?.preferredSports || []
  );

  useEffect(() => {
    authService.getMe().catch(() => {/* silent */});
    sportService
      .getSports()
      .then((list) => setSports(list.filter((s) => s.name !== 'general')))
      .catch(() => {});
  }, []);

  const togglePreferredSport = (sportId: string) => {
    setSelectedSportIds((prev) =>
      prev.includes(sportId) ? prev.filter((id) => id !== sportId) : [...prev, sportId]
    );
  };

  const pickAvatar = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'We need access to your photo library to set a profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setAvatarUri(result.assets[0].uri);
      setIsImageChanged(true);
    }
  };

  const { control, handleSubmit, formState: { errors }, setValue, watch } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    values: {
      name: user?.name || '',
      username: user?.username || '',
      bio: user?.bio || '',
      region: user?.region || '',
      city: user?.city || '',
      locality: user?.locality || '',
    }
  });

  const onSubmit = async (data: UpdateProfileInput) => {
    try {
      setIsLoading(true);
      let updatedAvatar = user?.avatar || null;

      // If user selected a new photo, upload it to backend media storage
      if (isImageChanged && avatarUri) {
        const uploaded = await mediaService.uploadMedia(avatarUri);
        updatedAvatar = uploaded.url;
      }

      const payload = {
        name: data.name?.trim(),
        username: data.username?.trim(),
        bio: data.bio ?? '',
        region: data.region ?? '',
        city: data.city ?? '',
        locality: data.locality ?? '',
        avatar: updatedAvatar,
        preferredSportIds: selectedSportIds,
      };

      const response = await api.patch('/users/me', payload);
      const updatedUser = response.data.data;

      // Immediately update local stores & query caches
      setUser(updatedUser);
      queryClient.setQueryData(['profile', 'me'], updatedUser);
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['feed'] });
      queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
      queryClient.invalidateQueries({ queryKey: ['clubs'] });

      Alert.alert('Success', 'Profile updated successfully!', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    } catch (error: any) {
      console.error('Profile update error:', error);
      Alert.alert(
        'Update Failed',
        error.response?.data?.message || 'Could not update profile.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const onError = (formErrors: any) => {
    const firstKey = Object.keys(formErrors)[0];
    const message = formErrors[firstKey]?.message || 'Please verify form inputs.';
    Alert.alert('Validation Error', message);
  };

  const regionValue = watch('region');
  const cityValue = watch('city');
  const localityValue = watch('locality');

  return (
    <FormScreen
      header={
        <View style={styles.header}>
          <Text style={styles.title}>Edit Profile</Text>
        </View>
      }
      footer={
        <StickyActionBar
          primaryButton={{
            label: 'Save Changes',
            onPress: handleSubmit(onSubmit, onError),
            isLoading,
          }}
          secondaryButton={{
            label: 'Cancel',
            onPress: () => router.back(),
            variant: 'ghost',
          }}
        />
      }
      contentContainerStyle={styles.scrollContent}
    >
      <View style={styles.avatarSection}>
        <TouchableOpacity onPress={pickAvatar} style={styles.avatarWrap} activeOpacity={0.8}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Text style={styles.avatarLetter}>
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </Text>
            </View>
          )}
          <View style={styles.cameraBadge}>
            <Text style={styles.cameraIcon}>📷</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity onPress={pickAvatar}>
          <Text style={styles.changePhotoText}>Change Profile Photo</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.form}>
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppTextInput
              label="Full Name"
              placeholder="John Doe"
              autoCapitalize="words"
              returnKeyType="next"
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
              error={errors.name?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="username"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppTextInput
              label="Username"
              placeholder="johndoe"
              autoCapitalize="none"
              returnKeyType="next"
              onBlur={onBlur}
              onChangeText={onChange}
              value={value}
              error={errors.username?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="bio"
          render={({ field: { onChange, onBlur, value } }) => (
            <AppTextInput
              label="Bio"
              placeholder="Tell us about yourself..."
              multiline
              maxHeight={140}
              onBlur={onBlur}
              onChangeText={onChange}
              value={value || ''}
              error={errors.bio?.message}
            />
          )}
        />

        <AddressSelector
          region={regionValue}
          city={cityValue}
          locality={localityValue}
          onChange={(newRegion, newCity, newLocality) => {
            setValue('region', newRegion, { shouldValidate: true });
            setValue('city', newCity, { shouldValidate: true });
            setValue('locality', newLocality, { shouldValidate: true });
          }}
        />

        {sports.length > 0 && (
          <View style={styles.sportsBlock}>
            <Text style={styles.sportsLabel}>Preferred Sports</Text>
            <Text style={styles.sportsHint}>
              Picking a sport auto-joins its official SportUp community.
            </Text>
            <View style={styles.sportsRow}>
              {sports.map((sp) => {
                const active = selectedSportIds.includes(sp.id);
                return (
                  <TouchableOpacity
                    key={sp.id}
                    style={[styles.sportChip, active && styles.sportChipActive]}
                    onPress={() => togglePreferredSport(sp.id)}
                  >
                    <Text style={[styles.sportChipText, active && styles.sportChipTextActive]}>
                      {sp.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: theme.spacing.xl,
    paddingBottom: 24,
  },
  header: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  title: {
    fontSize: theme.typography.size.xl,
    fontFamily: theme.typography.fontFamily.bold,
    color: theme.colors.text,
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: theme.spacing.xl,
  },
  sportsBlock: { gap: 6, marginTop: 6 },
  sportsLabel: { color: theme.colors.textSecondary, fontSize: 13, fontWeight: '700' },
  sportsHint: { color: theme.colors.textMuted, fontSize: 11 },
  sportsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  sportChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  sportChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  sportChipText: { color: theme.colors.textSecondary, fontSize: 12 },
  sportChipTextActive: { color: '#fff', fontWeight: '700' },
  avatarWrap: {
    position: 'relative',
    marginBottom: theme.spacing.xs,
  },
  avatarImg: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3,
    borderColor: theme.colors.primary,
  },
  avatarPlaceholder: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    fontSize: 38,
    color: theme.colors.text,
    fontFamily: theme.typography.fontFamily.bold,
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: 16,
    width: 32,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  cameraIcon: {
    fontSize: 14,
  },
  changePhotoText: {
    fontSize: theme.typography.size.sm,
    color: theme.colors.primary,
    fontFamily: theme.typography.fontFamily.semiBold,
    marginTop: theme.spacing.xs,
  },
  form: {
    marginBottom: theme.spacing.md,
  },
});
