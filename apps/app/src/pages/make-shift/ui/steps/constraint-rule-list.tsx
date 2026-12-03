import {cn} from '@dutying/utils/style';
import {type ReactNode, useId} from 'react';
import {useTypedTranslation} from '@/shared/hook/use-typed-translation';

type TConstraintRuleGroup = {
    category: string;
    label: string;
    count: number;
    content: ReactNode;
};

type TConstraintRuleListProps = {
    groups: TConstraintRuleGroup[];
    selectedCategory: string | null;
    collapsedCategories: ReadonlySet<string>;
    onToggleCategory: (category: string) => void;
};

type TConstraintCategoryTabsProps = {
    groups: Pick<TConstraintRuleGroup, 'category' | 'label' | 'count'>[];
    selectedCategory: string | null;
    onSelectCategory: (category: string | null) => void;
};

const controlFocusClass =
    'focus-visible:bg-[#E3DAFF] focus-visible:text-[#3D247C] focus-visible:underline focus-visible:outline-none forced-colors:focus-visible:outline-auto!';

export function ConstraintCategoryTabs({groups, selectedCategory, onSelectCategory}: TConstraintCategoryTabsProps) {
    const {t} = useTypedTranslation();
    const total = groups.reduce((count, group) => count + group.count, 0);
    const activeCategory = groups.some((group) => group.category === selectedCategory) ? selectedCategory : null;
    const categories = [{category: null, label: t('page.makeShift.constraints.list.all'), count: total}, ...groups];

    if (!total) return null;

    return (
        <div
            role="group"
            aria-label={t('page.makeShift.constraints.list.filterAria')}
            className="mb-3 flex min-w-0 flex-wrap gap-x-1.5 px-1"
        >
            {categories.map(({category, label, count}) => {
                const selected = activeCategory === category;

                return (
                    <button
                        key={category ?? 'ALL'}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onSelectCategory(category)}
                        className="group forced-colors:focus-visible:outline-auto! inline-flex min-h-[44px] max-w-full min-w-0 cursor-pointer items-center rounded-full font-apple text-[13px] leading-[18px] focus-visible:outline-none forced-colors:aria-pressed:underline"
                    >
                        <span
                            className={cn(
                                'inline-flex min-h-[36px] max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors group-focus-visible:bg-[#DDD1F4] group-focus-visible:text-[#3D247C] group-focus-visible:underline motion-reduce:transition-none',
                                selected
                                    ? 'bg-main-light font-semibold text-main-1 group-hover:bg-[#E5DCF7]'
                                    : 'bg-[#EDF0F4] font-medium text-[#596274] group-hover:bg-[#E3E8F0]',
                            )}
                        >
                            <span className="text-left">{label}</span>
                            <span className="shrink-0 text-[12px] font-normal tabular-nums">{count}</span>
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

export function ConstraintRuleList({groups, selectedCategory, collapsedCategories, onToggleCategory}: TConstraintRuleListProps) {
    const {t} = useTypedTranslation();
    const id = useId();
    // A deleted category returns to the full list without changing any saved condition.
    const activeCategory = groups.some((group) => group.category === selectedCategory) ? selectedCategory : null;
    const total = groups.reduce((count, group) => count + group.count, 0);

    if (!total) {
        return (
            <div className="rounded-[10px] bg-white px-4 py-5 text-center font-apple text-[13px] font-medium text-gray-4">
                {t('page.makeShift.constraints.empty')}
            </div>
        );
    }

    return (
        <div className="min-w-0">
            <div className="space-y-5">
                {groups
                    .filter((group) => activeCategory === null || group.category === activeCategory)
                    .map(({category, label, count, content}) => {
                        const expanded = activeCategory !== null || !collapsedCategories.has(category);
                        const contentId = `${id}-${category}`;

                        return (
                            <section key={category} aria-label={label}>
                                <h3>
                                    {activeCategory === null ? (
                                        <button
                                            type="button"
                                            aria-expanded={expanded}
                                            aria-controls={contentId}
                                            onClick={() => onToggleCategory(category)}
                                            className={cn(
                                                'flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left font-apple text-[13px] font-bold text-[#495163] hover:bg-[#ECEEF2]',
                                                controlFocusClass,
                                            )}
                                        >
                                            {label}
                                            <span className="font-medium text-[#626B7A] tabular-nums">{count}</span>
                                            <svg
                                                viewBox="0 0 16 16"
                                                aria-hidden="true"
                                                className={cn('ml-auto size-4 shrink-0', !expanded && '-rotate-90')}
                                            >
                                                <path fill="currentColor" d="m3 5 5 5 5-5H3Z" />
                                            </svg>
                                        </button>
                                    ) : (
                                        <span className="flex min-h-11 items-center gap-2 px-3 font-apple text-[13px] font-bold text-[#495163]">
                                            {label}
                                            <span className="font-medium text-[#626B7A] tabular-nums">{count}</span>
                                        </span>
                                    )}
                                </h3>
                                <div id={contentId} hidden={!expanded} className="space-y-2.5">
                                    {expanded ? content : null}
                                </div>
                            </section>
                        );
                    })}
            </div>
        </div>
    );
}
