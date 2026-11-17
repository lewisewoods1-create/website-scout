import { supabase } from './supabase';

/** Uploads to the public `media` bucket and returns the public URL. */
export async function uploadImage(file: File, folder: string) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image');
  if (file.size > 5 * 1024 * 1024) throw new Error('Images must be under 5MB');
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('media').upload(path, file, { cacheControl: '31536000', upsert: false });
  if (error) throw new Error(error.message);
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
}
