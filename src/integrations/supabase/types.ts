export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_settings: {
        Row: {
          active_min_attendance: number
          active_min_events: number
          active_min_hours: number
          active_min_recent: number
          attn_inactive_days: number
          attn_min_attendance: number
          attn_min_hours: number
          created_at: string
          high_min_attendance: number
          high_min_events: number
          high_min_hours: number
          high_min_recent: number
          id: boolean
          mod_min_attendance: number
          mod_min_events: number
          mod_min_hours: number
          mod_min_recent: number
          recent_days: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active_min_attendance?: number
          active_min_events?: number
          active_min_hours?: number
          active_min_recent?: number
          attn_inactive_days?: number
          attn_min_attendance?: number
          attn_min_hours?: number
          created_at?: string
          high_min_attendance?: number
          high_min_events?: number
          high_min_hours?: number
          high_min_recent?: number
          id?: boolean
          mod_min_attendance?: number
          mod_min_events?: number
          mod_min_hours?: number
          mod_min_recent?: number
          recent_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active_min_attendance?: number
          active_min_events?: number
          active_min_hours?: number
          active_min_recent?: number
          attn_inactive_days?: number
          attn_min_attendance?: number
          attn_min_hours?: number
          created_at?: string
          high_min_attendance?: number
          high_min_events?: number
          high_min_hours?: number
          high_min_recent?: number
          id?: boolean
          mod_min_attendance?: number
          mod_min_events?: number
          mod_min_hours?: number
          mod_min_recent?: number
          recent_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      attendance: {
        Row: {
          event_id: string
          hours: number
          id: string
          marked_at: string
          marked_by: string | null
          note: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          user_id: string
        }
        Insert: {
          event_id: string
          hours?: number
          id?: string
          marked_at?: string
          marked_by?: string | null
          note?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          user_id: string
        }
        Update: {
          event_id?: string
          hours?: number
          id?: string
          marked_at?: string
          marked_by?: string | null
          note?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      certificates: {
        Row: {
          academic_year: string | null
          description: string | null
          file_url: string | null
          id: string
          issued_at: string
          issued_by: string | null
          title: string
          total_hours: number
          user_id: string
          verification_code: string
        }
        Insert: {
          academic_year?: string | null
          description?: string | null
          file_url?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          title: string
          total_hours?: number
          user_id: string
          verification_code?: string
        }
        Update: {
          academic_year?: string | null
          description?: string | null
          file_url?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          title?: string
          total_hours?: number
          user_id?: string
          verification_code?: string
        }
        Relationships: []
      }
      community_roles: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          display_order: number
          id: string
          is_archived: boolean
          is_predefined: boolean
          name: string
          responsibilities: string | null
          tier: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number
          id?: string
          is_archived?: boolean
          is_predefined?: boolean
          name: string
          responsibilities?: string | null
          tier?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          display_order?: number
          id?: string
          is_archived?: boolean
          is_predefined?: boolean
          name?: string
          responsibilities?: string | null
          tier?: number
          updated_at?: string
        }
        Relationships: []
      }
      community_team: {
        Row: {
          contact: string | null
          created_at: string
          created_by: string | null
          custom_role: string | null
          department: string | null
          display_order: number
          end_date: string | null
          id: string
          is_active: boolean
          name: string | null
          photo_path: string | null
          responsibilities: string | null
          role: Database["public"]["Enums"]["community_role"] | null
          role_id: string
          start_date: string
          updated_at: string
          user_id: string
        }
        Insert: {
          contact?: string | null
          created_at?: string
          created_by?: string | null
          custom_role?: string | null
          department?: string | null
          display_order?: number
          end_date?: string | null
          id?: string
          is_active?: boolean
          name?: string | null
          photo_path?: string | null
          responsibilities?: string | null
          role?: Database["public"]["Enums"]["community_role"] | null
          role_id: string
          start_date?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          contact?: string | null
          created_at?: string
          created_by?: string | null
          custom_role?: string | null
          department?: string | null
          display_order?: number
          end_date?: string | null
          id?: string
          is_active?: boolean
          name?: string | null
          photo_path?: string | null
          responsibilities?: string | null
          role?: Database["public"]["Enums"]["community_role"] | null
          role_id?: string
          start_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_team_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "community_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      complaint_events: {
        Row: {
          actor_id: string | null
          complaint_id: string
          created_at: string
          event_type: string
          from_status: Database["public"]["Enums"]["complaint_status"] | null
          id: string
          is_internal: boolean
          note: string | null
          to_status: Database["public"]["Enums"]["complaint_status"] | null
        }
        Insert: {
          actor_id?: string | null
          complaint_id: string
          created_at?: string
          event_type: string
          from_status?: Database["public"]["Enums"]["complaint_status"] | null
          id?: string
          is_internal?: boolean
          note?: string | null
          to_status?: Database["public"]["Enums"]["complaint_status"] | null
        }
        Update: {
          actor_id?: string | null
          complaint_id?: string
          created_at?: string
          event_type?: string
          from_status?: Database["public"]["Enums"]["complaint_status"] | null
          id?: string
          is_internal?: boolean
          note?: string | null
          to_status?: Database["public"]["Enums"]["complaint_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "complaint_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaint_events_complaint_id_fkey"
            columns: ["complaint_id"]
            isOneToOne: false
            referencedRelation: "complaints"
            referencedColumns: ["id"]
          },
        ]
      }
      complaints: {
        Row: {
          attachment_paths: string[]
          category: string
          created_at: string
          description: string
          event_id: string | null
          id: string
          is_anonymous: boolean
          priority: Database["public"]["Enums"]["complaint_priority"]
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
          sla_due_at: string
          status: Database["public"]["Enums"]["complaint_status"]
          subject: string
          updated_at: string
          user_id: string
        }
        Insert: {
          attachment_paths?: string[]
          category?: string
          created_at?: string
          description: string
          event_id?: string | null
          id?: string
          is_anonymous?: boolean
          priority?: Database["public"]["Enums"]["complaint_priority"]
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sla_due_at?: string
          status?: Database["public"]["Enums"]["complaint_status"]
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attachment_paths?: string[]
          category?: string
          created_at?: string
          description?: string
          event_id?: string | null
          id?: string
          is_anonymous?: boolean
          priority?: Database["public"]["Enums"]["complaint_priority"]
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sla_due_at?: string
          status?: Database["public"]["Enums"]["complaint_status"]
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "complaints_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "complaints_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_manager_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_id: string
          event_type: string
          id: string
          metadata: Json
          note: string | null
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_id: string
          event_type: string
          id?: string
          metadata?: Json
          note?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_id?: string
          event_type?: string
          id?: string
          metadata?: Json
          note?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_manager_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_manager_events_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_manager_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_managers: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          created_at: string
          event_id: string
          id: string
          is_active: boolean
          removed_at: string | null
          removed_by: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          event_id: string
          id?: string
          is_active?: boolean
          removed_at?: string | null
          removed_by?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          event_id?: string
          id?: string
          is_active?: boolean
          removed_at?: string | null
          removed_by?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_managers_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_managers_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_managers_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_managers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_registrations: {
        Row: {
          event_id: string
          id: string
          registered_at: string
          user_id: string
        }
        Insert: {
          event_id: string
          id?: string
          registered_at?: string
          user_id: string
        }
        Update: {
          event_id?: string
          id?: string
          registered_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_registrations_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          actual_completion_at: string | null
          banner_url: string | null
          capacity: number | null
          completed_manually: boolean
          created_at: string
          created_by: string | null
          description: string | null
          end_at: string
          event_type: Database["public"]["Enums"]["event_type"]
          hours_awarded: number
          id: string
          is_camp: boolean
          location: string | null
          manager_id: string | null
          start_at: string
          status: Database["public"]["Enums"]["event_status"]
          title: string
          updated_at: string
        }
        Insert: {
          actual_completion_at?: string | null
          banner_url?: string | null
          capacity?: number | null
          completed_manually?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_at: string
          event_type?: Database["public"]["Enums"]["event_type"]
          hours_awarded?: number
          id?: string
          is_camp?: boolean
          location?: string | null
          manager_id?: string | null
          start_at: string
          status?: Database["public"]["Enums"]["event_status"]
          title: string
          updated_at?: string
        }
        Update: {
          actual_completion_at?: string | null
          banner_url?: string | null
          capacity?: number | null
          completed_manually?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          end_at?: string
          event_type?: Database["public"]["Enums"]["event_type"]
          hours_awarded?: number
          id?: string
          is_camp?: boolean
          location?: string | null
          manager_id?: string | null
          start_at?: string
          status?: Database["public"]["Enums"]["event_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          comment: string | null
          created_at: string
          event_id: string
          id: string
          rating: number
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          event_id: string
          id?: string
          rating: number
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          event_id?: string
          id?: string
          rating?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      gallery: {
        Row: {
          caption: string | null
          created_at: string
          event_id: string | null
          id: string
          image_url: string
          uploaded_by: string | null
        }
        Insert: {
          caption?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          image_url: string
          uploaded_by?: string | null
        }
        Update: {
          caption?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          image_url?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gallery_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      historical_nss_records: {
        Row: {
          attended_count: number
          certificates_count: number
          created_at: string
          events_count: number
          hours: number
          id: string
          imported_at: string
          imported_by: string | null
          remarks: string | null
          session_label: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          attended_count?: number
          certificates_count?: number
          created_at?: string
          events_count?: number
          hours?: number
          id?: string
          imported_at?: string
          imported_by?: string | null
          remarks?: string | null
          session_label?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          attended_count?: number
          certificates_count?: number
          created_at?: string
          events_count?: number
          hours?: number
          id?: string
          imported_at?: string
          imported_by?: string | null
          remarks?: string | null
          session_label?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      hours_log: {
        Row: {
          awarded_at: string
          awarded_by: string | null
          event_id: string | null
          hours: number
          id: string
          reason: string
          user_id: string
        }
        Insert: {
          awarded_at?: string
          awarded_by?: string | null
          event_id?: string | null
          hours: number
          id?: string
          reason: string
          user_id: string
        }
        Update: {
          awarded_at?: string
          awarded_by?: string | null
          event_id?: string | null
          hours?: number
          id?: string
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hours_log_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_edit_history: {
        Row: {
          audience: Database["public"]["Enums"]["notice_audience"]
          body: string
          edited_at: string
          edited_by: string | null
          id: string
          is_pinned: boolean
          notice_id: string
          priority: Database["public"]["Enums"]["notice_priority"]
          title: string
        }
        Insert: {
          audience: Database["public"]["Enums"]["notice_audience"]
          body: string
          edited_at?: string
          edited_by?: string | null
          id?: string
          is_pinned: boolean
          notice_id: string
          priority: Database["public"]["Enums"]["notice_priority"]
          title: string
        }
        Update: {
          audience?: Database["public"]["Enums"]["notice_audience"]
          body?: string
          edited_at?: string
          edited_by?: string | null
          id?: string
          is_pinned?: boolean
          notice_id?: string
          priority?: Database["public"]["Enums"]["notice_priority"]
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_edit_history_notice_id_fkey"
            columns: ["notice_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id"]
          },
        ]
      }
      notices: {
        Row: {
          attachment_url: string | null
          audience: Database["public"]["Enums"]["notice_audience"]
          body: string
          created_at: string
          created_by: string | null
          id: string
          is_pinned: boolean
          priority: Database["public"]["Enums"]["notice_priority"]
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          attachment_url?: string | null
          audience?: Database["public"]["Enums"]["notice_audience"]
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_pinned?: boolean
          priority?: Database["public"]["Enums"]["notice_priority"]
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          attachment_url?: string | null
          audience?: Database["public"]["Enums"]["notice_audience"]
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_pinned?: boolean
          priority?: Database["public"]["Enums"]["notice_priority"]
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          id: string
          kind: string
          link: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          address: string | null
          avatar_url: string | null
          blood_group: string | null
          created_at: string
          date_of_birth: string | null
          department: string | null
          email: string | null
          full_name: string
          gender: string | null
          id: string
          is_alumni: boolean
          joined_at: string
          phone: string | null
          roll_number: string | null
          updated_at: string
          year: number | null
        }
        Insert: {
          address?: string | null
          avatar_url?: string | null
          blood_group?: string | null
          created_at?: string
          date_of_birth?: string | null
          department?: string | null
          email?: string | null
          full_name?: string
          gender?: string | null
          id: string
          is_alumni?: boolean
          joined_at?: string
          phone?: string | null
          roll_number?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          address?: string | null
          avatar_url?: string | null
          blood_group?: string | null
          created_at?: string
          date_of_birth?: string | null
          department?: string | null
          email?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          is_alumni?: boolean
          joined_at?: string
          phone?: string | null
          roll_number?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: []
      }
      task_assignments: {
        Row: {
          completed_at: string | null
          completion_note: string | null
          completion_proof_paths: string[]
          completion_reference_link: string | null
          completion_requested_at: string | null
          created_at: string
          id: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          task_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          completion_note?: string | null
          completion_proof_paths?: string[]
          completion_reference_link?: string | null
          completion_requested_at?: string | null
          created_at?: string
          id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          completion_note?: string | null
          completion_proof_paths?: string[]
          completion_reference_link?: string | null
          completion_requested_at?: string | null
          created_at?: string
          id?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignments_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      task_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          from_status: Database["public"]["Enums"]["task_status"] | null
          id: string
          metadata: Json
          note: string | null
          task_id: string
          to_status: Database["public"]["Enums"]["task_status"] | null
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          from_status?: Database["public"]["Enums"]["task_status"] | null
          id?: string
          metadata?: Json
          note?: string | null
          task_id: string
          to_status?: Database["public"]["Enums"]["task_status"] | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          from_status?: Database["public"]["Enums"]["task_status"] | null
          id?: string
          metadata?: Json
          note?: string | null
          task_id?: string
          to_status?: Database["public"]["Enums"]["task_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "task_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_role_targets: {
        Row: {
          created_at: string
          id: string
          role_id: string
          task_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role_id: string
          task_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_role_targets_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "community_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_role_targets_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_targets: {
        Row: {
          created_at: string
          id: string
          task_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_targets_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_targets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assigned_by: string
          assigned_to: string | null
          attachments: string[]
          audience: Database["public"]["Enums"]["task_audience"]
          completed_at: string | null
          completion_note: string | null
          completion_proof_paths: string[]
          completion_reference_link: string | null
          completion_requested_at: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          priority: Database["public"]["Enums"]["task_priority"]
          reference_link: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
        }
        Insert: {
          assigned_by: string
          assigned_to?: string | null
          attachments?: string[]
          audience?: Database["public"]["Enums"]["task_audience"]
          completed_at?: string | null
          completion_note?: string | null
          completion_proof_paths?: string[]
          completion_reference_link?: string | null
          completion_requested_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          reference_link?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
        }
        Update: {
          assigned_by?: string
          assigned_to?: string | null
          attachments?: string[]
          audience?: Database["public"]["Enums"]["task_audience"]
          completed_at?: string | null
          completion_note?: string | null
          completion_proof_paths?: string[]
          completion_reference_link?: string | null
          completion_requested_at?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          reference_link?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_complaint_note: {
        Args: { _id: string; _internal?: boolean; _note: string }
        Returns: undefined
      }
      admin_notify_user: {
        Args: {
          _body?: string
          _kind?: string
          _link?: string
          _title: string
          _user_id: string
        }
        Returns: undefined
      }
      assign_event_managers: {
        Args: { _event_id: string; _user_ids: string[] }
        Returns: number
      }
      can_see_task: {
        Args: { _task_id: string; _user_id: string }
        Returns: boolean
      }
      compute_event_status: {
        Args: { _end: string; _start: string }
        Returns: Database["public"]["Enums"]["event_status"]
      }
      create_task: {
        Args: {
          _audience?: Database["public"]["Enums"]["task_audience"]
          _description?: string
          _due_date?: string
          _priority?: Database["public"]["Enums"]["task_priority"]
          _reference_link?: string
          _role_ids?: string[]
          _title: string
          _user_ids?: string[]
        }
        Returns: string
      }
      ensure_task_assignment: {
        Args: { _task_id: string }
        Returns: {
          completed_at: string | null
          completion_note: string | null
          completion_proof_paths: string[]
          completion_reference_link: string | null
          completion_requested_at: string | null
          created_at: string
          id: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          task_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "task_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      event_manager_stats: {
        Args: { _user_id?: string }
        Returns: {
          avatar_url: string
          avg_attendance: number
          certificates_generated: number
          community_role: string
          completed_events: number
          completion_rate: number
          feedback_score: number
          full_name: string
          hours_generated: number
          last_assigned_at: string
          ongoing_events: number
          total_events: number
          upcoming_events: number
          user_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      mark_event_completed: { Args: { _event_id: string }; Returns: undefined }
      notify_all_users: {
        Args: { _body: string; _kind: string; _link: string; _title: string }
        Returns: undefined
      }
      nss_totals: {
        Args: { _user_id?: string }
        Returns: {
          attendance_hours: number
          attendance_pct: number
          attention_score: number
          avatar_url: string
          community_role: string
          completed_tasks: number
          current_certificates: number
          current_events: number
          current_hours: number
          department: string
          full_name: string
          historical_certificates: number
          historical_events: number
          historical_hours: number
          joined_at: string
          last_attendance_at: string
          manual_hours: number
          pending_tasks: number
          recent_events: number
          registered_events: number
          roll_number: string
          status: string
          total_certificates: number
          total_events: number
          total_hours: number
          user_id: string
          year: number
        }[]
      }
      remove_event_manager: {
        Args: { _event_id: string; _user_id: string }
        Returns: undefined
      }
      request_task_completion: {
        Args: {
          _link?: string
          _note?: string
          _proof_paths?: string[]
          _task_id: string
        }
        Returns: undefined
      }
      review_task_completion: {
        Args: {
          _approve: boolean
          _note?: string
          _task_id: string
          _user_id?: string
        }
        Returns: undefined
      }
      self_check_in: { Args: { _event_id: string }; Returns: string }
      start_task: { Args: { _task_id: string }; Returns: undefined }
      sync_task_status: { Args: { _task_id: string }; Returns: undefined }
      update_complaint_status: {
        Args: {
          _id: string
          _note?: string
          _resolution?: string
          _status: Database["public"]["Enums"]["complaint_status"]
        }
        Returns: undefined
      }
      verify_certificate: {
        Args: { _code: string }
        Returns: {
          academic_year: string
          full_name: string
          issued_at: string
          title: string
          total_hours: number
        }[]
      }
      volunteer_activity: {
        Args: { _user_id?: string }
        Returns: {
          attendance_pct: number
          attention_score: number
          avatar_url: string
          community_role: string
          completed_tasks: number
          current_events: number
          current_hours: number
          department: string
          full_name: string
          historical_events: number
          historical_hours: number
          last_attendance_at: string
          pending_tasks: number
          recent_events: number
          registered_events: number
          roll_number: string
          status: string
          total_events: number
          total_hours: number
          user_id: string
          year: number
        }[]
      }
      volunteer_departments: {
        Args: never
        Returns: {
          department: string
        }[]
      }
      volunteer_directory: {
        Args: {
          _department?: string
          _dir?: string
          _limit?: number
          _offset?: number
          _search?: string
          _sort?: string
          _status?: string
        }
        Returns: {
          rows: Json
          total: number
        }[]
      }
    }
    Enums: {
      app_role: "super_admin" | "admin" | "volunteer"
      attendance_status: "present" | "absent" | "late" | "excused"
      community_role:
        | "nss_leader"
        | "digital_head"
        | "event_head"
        | "volunteer_coordinator"
        | "social_media_head"
        | "design_head"
        | "documentation_head"
        | "custom"
      complaint_priority: "low" | "normal" | "high" | "urgent"
      complaint_status:
        | "open"
        | "under_review"
        | "in_progress"
        | "resolved"
        | "rejected"
        | "closed"
      event_status: "upcoming" | "ongoing" | "completed" | "cancelled"
      event_type:
        | "regular"
        | "camp"
        | "drive"
        | "workshop"
        | "awareness"
        | "other"
      notice_audience: "all" | "volunteers" | "admins"
      notice_priority: "normal" | "important" | "urgent"
      task_audience: "individual" | "community" | "roles"
      task_priority: "low" | "normal" | "high" | "urgent"
      task_status:
        | "pending"
        | "in_progress"
        | "completion_requested"
        | "completed"
        | "changes_requested"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "volunteer"],
      attendance_status: ["present", "absent", "late", "excused"],
      community_role: [
        "nss_leader",
        "digital_head",
        "event_head",
        "volunteer_coordinator",
        "social_media_head",
        "design_head",
        "documentation_head",
        "custom",
      ],
      complaint_priority: ["low", "normal", "high", "urgent"],
      complaint_status: [
        "open",
        "under_review",
        "in_progress",
        "resolved",
        "rejected",
        "closed",
      ],
      event_status: ["upcoming", "ongoing", "completed", "cancelled"],
      event_type: [
        "regular",
        "camp",
        "drive",
        "workshop",
        "awareness",
        "other",
      ],
      notice_audience: ["all", "volunteers", "admins"],
      notice_priority: ["normal", "important", "urgent"],
      task_audience: ["individual", "community", "roles"],
      task_priority: ["low", "normal", "high", "urgent"],
      task_status: [
        "pending",
        "in_progress",
        "completion_requested",
        "completed",
        "changes_requested",
      ],
    },
  },
} as const
