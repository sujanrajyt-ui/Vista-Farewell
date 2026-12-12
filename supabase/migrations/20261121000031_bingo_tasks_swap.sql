-- 31: four Farewell Bingo squares swapped (organisers' choice, 21 Nov; no squares ticked yet).
update private.bingo_tasks t
   set label = v.label
  from (values
    (1, 'With a junior you''ll miss'),
    (2, 'With your project partner'),
    (5, 'Hugging your best friend'),
    (8, 'Write "The Last Waltz" on your classroom board')
  ) as v(pos, label)
 where t.pos = v.pos;
