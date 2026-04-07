-- Create the chat_history table
CREATE TABLE public.chat_history (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    role text NOT NULL,
    content text NOT NULL,
    CONSTRAINT chat_history_pkey PRIMARY KEY (id)
);

-- Enable Row Level Security (RLS)
ALTER TABLE public.chat_history ENABLE ROW LEVEL SECURITY;

-- Create a policy that allows anonymous inserts (since we are testing directly from the frontend)
CREATE POLICY "Allow public insert" ON public.chat_history
    FOR INSERT 
    TO public
    WITH CHECK (true);

-- Create a policy that allows anonymous reads (if you want to fetch and display past chats later)
CREATE POLICY "Allow public read" ON public.chat_history
    FOR SELECT 
    TO public
    USING (true);
