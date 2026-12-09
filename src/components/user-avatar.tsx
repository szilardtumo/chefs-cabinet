import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';

export function UserAvatar({
  user,
  size,
  className,
}: {
  user: { name: string; imageUrl?: string };
  size?: 'default' | 'sm' | 'lg';
  className?: string;
}) {
  const initials = user.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <Avatar size={size} className={className}>
      <AvatarImage src={user.imageUrl} alt={user.name} />
      <AvatarFallback>{initials}</AvatarFallback>
    </Avatar>
  );
}
