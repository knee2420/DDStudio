import './plan.css';
import { registerChatTray } from '../../../browser/chatExtensions';
import { TodoList } from './todoList';

registerChatTray({ id: 'todos', order: 1, component: TodoList });
