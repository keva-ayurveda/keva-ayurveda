/**
 * Blog cover upload (Keva-owned; see BLOG.md). Same checks and compression as a product image
 * (lib/upload), but stored in the `blogs/` folder, next to the covers imported from WordPress, so blog pictures
 * and product pictures stay apart in the bucket (`blogs/` beside `products/`).
 */
import { supabase } from './supabase';
import { prepareProductImage } from './upload';

const BUCKET = 'product-media'; // the store's one public media bucket (staff write, public read)

export async function uploadBlogImage(input: File): Promise<string> {
  if (!supabase) throw new Error('Storage is not configured.');
  const file = await prepareProductImage(input);
  const ext = file.type === 'image/jpeg' ? 'jpg' : 'webp';
  const path = `blogs/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
