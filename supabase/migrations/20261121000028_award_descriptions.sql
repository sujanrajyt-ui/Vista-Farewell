-- The organisers' full award descriptions (replacing the shortened ones from migration 26).
update private.ua_awards a
   set blurb = v.blurb
  from (values
    (1,  'For the person who rarely attends lectures but somehow remains on the class list.'),
    (2,  'For the person who contributes the least to group projects but always gets their name on the final submission.'),
    (3,  'For the person whose notes save everyone during exams.'),
    (4,  'For the person who is always on the faculty''s good side and gets away with almost anything.'),
    (5,  'For the person who spends most lectures sleeping or struggling to stay awake.'),
    (6,  'For the person known for flirting, dating and having admirers across campus.'),
    (7,  'For the person who knows everyone''s gossip and is always updated on campus drama.'),
    (8,  'For the person who is always the best dressed and never misses a chance to make a fashion statement.'),
    (9,  'For the person who spends the most time at the canteen and knows every item on the menu.'),
    (10, 'For the person who has an obvious crush that everyone knows about except their crush.'),
    (11, 'For the person who knows almost everyone on campus and can strike up a conversation with anyone.')
  ) as v(id, blurb)
 where a.id = v.id;
