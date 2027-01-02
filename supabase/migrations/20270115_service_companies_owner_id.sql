ALTER TABLE public.service_companies ADD COLUMN IF NOT EXISTS owner_id uuid;
UPDATE public.service_companies sc SET owner_id = tm.user_id FROM public.team_members tm WHERE tm.business_id = sc.id AND tm.role = 'owner' AND tm.user_id IS NOT NULL AND sc.owner_id IS NULL;
CREATE INDEX IF NOT EXISTS service_companies_owner_id_idx ON public.service_companies(owner_id);
NOTIFY pgrst, 'reload schema';
