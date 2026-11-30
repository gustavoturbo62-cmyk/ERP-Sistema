import React, { useRef, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { WhatsAppAiToolTrace, WhatsAppModuleConfig } from '../../types/whatsapp';
import { simulateWhatsAppAiTurn } from '../../utils/whatsappService';

interface SimulatorMessage {
  id: string;
  sender: 'customer' | 'bot';
  text: string;
  toolTrace?: WhatsAppAiToolTrace[];
  timestamp: string;
}

interface WhatsAppSimulatorDrawerProps {
  open: boolean;
  onClose: () => void;
  config: WhatsAppModuleConfig;
}

const QUICK_PROMPTS = [
  '¿Qué pizzas tienen disponibles hoy?',
  '¿Tienen pizza de sushi?',
  'Quiero pedir una pizza familiar con gaseosa',
  '¿En qué estado va mi último pedido?',
];

export const WhatsAppSimulatorDrawer: React.FC<WhatsAppSimulatorDrawerProps> = ({
  open,
  onClose,
  config,
}) => {
  const { tenants, customization, geminiConfig, dispatchToast } = useSettings();
  const { products, orders } = useOrderCatalog();

  const [sessionId, setSessionId] = useState(() => `sim_${Date.now()}`);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [expandedTrace, setExpandedTrace] = useState<Record<string, boolean>>({});
  const [cart, setCart] = useState<
    Array<{ productId: string; productName: string; unitPrice: number; quantity: number }>
  >([]);
  const [messages, setMessages] = useState<SimulatorMessage[]>([
    {
      id: 'sim_welcome',
      sender: 'bot',
      text: `¡Hola! Soy el simulador en vivo del Agente IA de *${customization.appName}*. Pregúntame por productos reales, stock, políticas o intenta hacer un pedido.`,
      timestamp: new Date().toISOString(),
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  if (!open) return null;

  const branchPayload = tenants.map((t) => ({
    id: t.id,
    name: t.name,
    address: t.operations?.address,
    lat: t.operations?.latitude,
    lng: t.operations?.longitude,
    deliveryRadiusKm: t.operations?.deliveryRadiusKm,
    deliveryFee: t.operations?.deliveryTariff?.baseFallbackFeeSoles ?? 0,
    polygon: Array.isArray(t.operations?.coveragePolygon)
      ? t.operations.coveragePolygon.map(([lng, lat]) => ({ lat, lng }))
      : undefined,
  }));

  const handleReset = async () => {
    const nextSession = `sim_${Date.now()}`;
    setSessionId(nextSession);
    setCart([]);
    setMessages([
      {
        id: `sim_welcome_${Date.now()}`,
        sender: 'bot',
        text: `Sesión reiniciada. Escribe como si fueras un cliente de WhatsApp para probar el Agente IA de *${customization.appName}*.`,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isLoading) return;
    setInput('');

    const userMsg: SimulatorMessage = {
      id: `u_${Date.now()}`,
      sender: 'customer',
      text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    const res = await simulateWhatsAppAiTurn({
      config,
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      brandName: customization.appName,
      sessionId,
      customerPhone: '51999888777',
      customerName: 'Cliente Simulador',
      userText: text,
      products,
      branches: branchPayload,
      orders,
    });

    setIsLoading(false);
    setCart(res.cart || []);

    const botMsg: SimulatorMessage = {
      id: `b_${Date.now()}`,
      sender: 'bot',
      text: res.replyText,
      toolTrace: res.toolTrace,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, botMsg]);

    if (res.createdOrder) {
      dispatchToast(
        'Pedido simulado creado',
        `Orden ${res.createdOrder.orderNumber} por S/ ${res.createdOrder.total.toFixed(2)}`,
        'success'
      );
    }

    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);
  };

  const cartTotal = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-white dark:bg-zinc-900 border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col"
      >
        {/* Drawer Header */}
        <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                Simulador Agente IA
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Prueba real contra catálogo, stock y Base de Conocimiento
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              title="Reiniciar conversación"
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Cerrar simulador"
              className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Prompts */}
        <div className="px-4 py-2 border-b border-zinc-100 dark:border-zinc-800 flex gap-1.5 overflow-x-auto">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void handleSend(q)}
              disabled={isLoading}
              className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-300 hover:border-violet-500 whitespace-nowrap shrink-0 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Live Cart Banner */}
        {cart.length > 0 && (
          <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
              <ShoppingBag className="w-3.5 h-3.5" />
              Carrito IA ({cart.reduce((s, i) => s + i.quantity, 0)} ítems)
            </div>
            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
              S/ {cartTotal.toFixed(2)}
            </span>
          </div>
        )}

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/70 dark:bg-zinc-950/40"
        >
          {messages.map((msg) => {
            const isUser = msg.sender === 'customer';
            const hasTools = Boolean(msg.toolTrace && msg.toolTrace.length > 0);
            const showTrace = Boolean(expandedTrace[msg.id]);

            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed shadow-xs ${
                    isUser
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  {msg.text}
                </div>

                {hasTools && (
                  <div className="mt-1.5 max-w-[88%]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTrace((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                      className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 hover:bg-violet-500/25"
                    >
                      <Wrench className="w-2.5 h-2.5" />
                      {msg.toolTrace!.length} herramienta(s) ERP consultada(s)
                      {showTrace ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>

                    {showTrace && (
                      <div className="mt-1 p-2 rounded-xl border border-violet-500/20 bg-violet-500/5 space-y-1 text-[10px] font-mono">
                        {msg.toolTrace!.map((t, i) => (
                          <div key={`${msg.id}_t_${i}`} className="text-zinc-700 dark:text-zinc-300">
                            <span className="font-bold text-violet-600 dark:text-violet-400">
                              {t.tool}
                            </span>
                            <span className="text-zinc-500"> → {t.resultSummary}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-violet-600 dark:text-violet-400">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
              Consultando ERP con Gemini...
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2 bg-white dark:bg-zinc-900"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Escribe como un cliente de WhatsApp..."
            className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <Send className="w-3.5 h-3.5" />
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
};
