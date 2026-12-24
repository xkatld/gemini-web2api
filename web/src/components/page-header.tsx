export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children?: React.ReactNode
}) {
  return (
    <div className='flex flex-wrap items-end justify-between gap-2'>
      <div>
        <h2 className='text-xl font-bold tracking-tight sm:text-2xl'>
          {title}
        </h2>
        {description && <p className='text-muted-foreground'>{description}</p>}
      </div>
      {children && (
        <div className='flex flex-wrap items-center justify-end gap-2'>{children}</div>
      )}
    </div>
  )
}