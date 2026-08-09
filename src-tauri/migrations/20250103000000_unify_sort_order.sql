-- Offset all server_profiles sort_order by +10000 so they don't collide
-- with folders' sort_order values. This preserves the current visual order
-- (folders first, then profiles) as the starting state for unified ordering.
UPDATE server_profiles SET sort_order = sort_order + 10000;
