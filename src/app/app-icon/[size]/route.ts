import { appIcon } from '@/lib/app-icon';

export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = () => [{ size: '192' }, { size: '512' }];

/** Icons for the web app manifest (Android home screens). */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  return appIcon(Number((await params).size));
}
