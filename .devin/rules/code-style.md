---
trigger: always_on
---

## Code Style

### Conditional classNames

Always use the `cn()` utility from `@/lib/utils` for conditional class names. Never use template literal interpolation for conditional classes.

```tsx
// Good
<div className={cn('base', { 'conditional-class': condition })} />

// Bad
<div className={cn('base classes', condition && 'conditional-class')} />
<div className={`base classes ${condition ? 'yes' : 'no'}`} />
```
