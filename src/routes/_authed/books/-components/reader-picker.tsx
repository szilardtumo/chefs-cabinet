import { api } from '@convex/_generated/api';
import { convexQuery } from '@convex-dev/react-query';
import { useSuspenseQuery } from '@tanstack/react-query';
import { sortBy } from 'es-toolkit';
import { ChevronDown, Star, Users } from 'lucide-react';
import { useHousehold } from '@/components/scope';
import { AvatarGroup } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Faceted,
  FacetedContent,
  FacetedEmpty,
  FacetedGroup,
  FacetedInput,
  FacetedItem,
  FacetedItemIndicator,
  FacetedList,
  FacetedTrigger,
} from '@/components/ui/faceted';
import { UserAvatar } from '@/components/user-avatar';

type ReaderPickerProps =
  | { multiple: true; value: string[]; onChange: (userIds: string[]) => void }
  | { multiple?: false; value: string; onChange: (userId: string) => void };

/**
 * Whose books to see: 'me', or people who share their reading with the user, searchable so it fits any number of
 * them. With `multiple`, several at once. Hidden while nobody shares.
 */
export function ReaderPicker(props: ReaderPickerProps) {
  const { data } = useSuspenseQuery(convexQuery(api.readingShares.get, {}));
  const { members } = useHousehold();
  if (data.shelves.length === 0) return null;

  const me = members.find((member) => member.isMe);
  const people = [
    { userId: 'me', name: me?.name ?? 'You', imageUrl: me?.imageUrl, label: 'You' },
    ...sortBy(data.shelves, [(shelf) => !shelf.followed]).map((shelf) => ({
      ...shelf,
      label: shelf.name.split(' ')[0],
    })),
  ];
  const selected = people.filter((person) =>
    props.multiple ? props.value.includes(person.userId) : props.value === person.userId,
  );
  const isEveryone = props.multiple && people.length > 2 && selected.length === people.length;
  const label = isEveryone
    ? 'Everyone'
    : selected.length > 2
      ? `${selected.length} people`
      : selected.map((person) => person.label).join(' and ');

  return (
    <Faceted
      multiple={!!props.multiple}
      value={props.value}
      onValueChange={(value) => {
        // Something always stays picked
        if (props.multiple && Array.isArray(value) && value.length) props.onChange(value);
        if (!props.multiple && typeof value === 'string') props.onChange(value);
      }}
    >
      <FacetedTrigger asChild>
        <Button variant="outline" className="max-w-full" aria-label="Whose books">
          <AvatarGroup className="-space-x-1.5 *:data-[slot=avatar]:size-5">
            {selected.slice(0, 3).map((person) => (
              <UserAvatar key={person.userId} user={person} />
            ))}
          </AvatarGroup>
          <span className="truncate">{label}</span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </FacetedTrigger>
      <FacetedContent className="w-60">
        <FacetedInput placeholder="Search people" />
        <FacetedList>
          <FacetedEmpty>Nobody found</FacetedEmpty>
          <FacetedGroup className="max-h-75 overflow-y-auto">
            {props.multiple && people.length > 2 && (
              <FacetedItem
                value="everyone"
                data-checked={isEveryone || undefined}
                onSelect={() => props.onChange(people.map((person) => person.userId))}
              >
                <Users className="mx-0.5" />
                Everyone
                <FacetedItemIndicator />
              </FacetedItem>
            )}
            {people.map((person) => (
              <FacetedItem key={person.userId} value={person.userId} keywords={[person.name, person.label]}>
                <UserAvatar user={person} className="size-5" />
                <span className="flex-1 truncate">{person.userId === 'me' ? 'You' : person.name}</span>
                {'followed' in person && person.followed && (
                  <Star className="size-3 fill-current text-muted-foreground" aria-label="Followed" />
                )}
                <FacetedItemIndicator />
              </FacetedItem>
            ))}
          </FacetedGroup>
        </FacetedList>
      </FacetedContent>
    </Faceted>
  );
}
